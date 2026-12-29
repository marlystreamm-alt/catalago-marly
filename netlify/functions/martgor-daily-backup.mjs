import { scheduledJobsAllowed } from "../../src/integrations/supabase/environment.server.ts";
import { scheduledBackup } from "../../src/lib/backups/backup-cycle.server.mjs";
import { recordBackupOutcome } from "../../src/lib/backups/backup-health.server.mjs";
import { backupConfig } from "../../src/lib/backups/backup-transport.server.mjs";
import { sendMultipartBackup } from "../../src/lib/backups/backup-multipart.server.mjs";
import { readSnapshot } from "../../src/lib/backups/backup-snapshot.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

export default async function (request, context) {
  if (!scheduledJobsAllowed(context?.deploy?.context)) return Response.json({ok:true,disabled:true});
  const now = new Date();
  if (request && process.env.MA2_BACKUP_MODE === "live" && now.getUTCHours() === 9 &&
      now.getUTCMinutes() < 15) {
    return scheduledBackup("principal", context, supabaseAdmin);
  }
  // The Netlify Run now control remains available outside the daily window.
  // Production only; absent mode disables all operations.
  const mode = process.env.MA2_BACKUP_MODE;
  const isProduction = context?.deploy?.context === "production";
  const enabled = ["synthetic", "live"].includes(mode);
  if (!isProduction || !enabled) {
    console.info("martgor_backup_disabled", JSON.stringify({ isProduction, enabled }));
    return Response.json({ ok: true, disabled: true });
  }
  let stage = "configuration";
  try {
    const config = backupConfig(process.env);
    stage = "snapshot";
    const payload =
      mode === "synthetic"
        ? {
            kind: "synthetic-test",
            createdAt: new Date().toISOString(),
            rows: [{ id: "test", name: "FICTICIO" }],
          }
        : await readSnapshot(supabaseAdmin);
    stage = "encrypt_and_upload";
    const receipt = await sendMultipartBackup(payload, config);
    try {
      await recordBackupOutcome(supabaseAdmin, "completed", "Respaldo cifrado guardado");
    } catch {
      console.warn("martgor_backup_status_unavailable");
    }
    return Response.json({ ok: true, mode, fileId: receipt.id });
  } catch (error) {
    const message = typeof error?.message === "string" ? error.message : "";
    const code =
      message === "Invalid backup configuration"
        ? "invalid_configuration"
        : message === "Snapshot exceeds recovery limit"
          ? "snapshot_too_large"
          : message === "Backup recovery check failed" || message === "Local recovery failed"
            ? "local_recovery_failed"
            : message === "Backup exceeds receiver limit"
              ? "receiver_size_limit"
              : message === "Unexpected backup redirect"
                ? "unexpected_receiver_redirect"
                : message === "Backup receiver HTTP failure"
                  ? "receiver_http_failure"
                  : message === "Backup receiver rejected request"
                    ? "receiver_rejected_request"
                    : message === "Corrupted part" ||
                        message === "Corrupted backup" ||
                        message === "Corrupted snapshot"
                      ? "local_integrity_failed"
                      : "unexpected_error";
    // Never log raw error text, configuration, payloads, or provider responses.
    console.error("martgor_backup_failed", JSON.stringify({ stage, code }));
    try {
      await recordBackupOutcome(supabaseAdmin, "failed", JSON.stringify({ stage, code }));
    } catch {
      console.warn("martgor_backup_status_unavailable");
    }
    return Response.json({ ok: false, error: "Backup failed", stage, code }, { status: 500 });
  }
}
// 09:00 UTC = 03:00 America/Monterrey.
export const config = { schedule: "0 9 * * *" };
