import { backupConfig } from "../../src/lib/backups/backup-transport.server.mjs";
import { sendMultipartBackup } from "../../src/lib/backups/backup-multipart.server.mjs";
import { readSnapshot } from "../../src/lib/backups/backup-snapshot.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

export default async function () {
  // Production only; absent mode disables all operations.
  const mode = process.env.MA2_BACKUP_MODE;
  if (process.env.CONTEXT !== "production" || !["synthetic", "live"].includes(mode)) {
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
    return Response.json({ ok: false, error: "Backup failed", stage, code }, { status: 500 });
  }
}
// 09:00 UTC = 03:00 America/Monterrey.
export const config = { schedule: "0 9 * * *" };
