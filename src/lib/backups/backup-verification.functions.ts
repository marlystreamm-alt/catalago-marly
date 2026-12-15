import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type BackupVerification =
  | { status: "verified"; parts: number; tables: number; records: number }
  | { status: "busy" | "unavailable" | "invalid" | "unauthorized" | "failed" };

export const verifyBackup = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({
    token: z.string().regex(/^ma2s_[A-Za-z0-9_-]{20,160}$/),
    manifest: z.string().trim().min(1).max(1024),
  }).parse(value))
  .handler(async ({ data }): Promise<BackupVerification> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");

    const { requireServerSession } = await import("@/lib/sessions.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      await requireServerSession(data.token, undefined, { trackActivity: false });
      const { data: settings, error } = await supabaseAdmin
        .from("notification_settings").select("admin_must_change").eq("id", 1).single();
      if (error || !settings || settings.admin_must_change) return { status: "unauthorized" };
    } catch {
      return { status: "unauthorized" };
    }

    const { backupManifestId, verifyDriveBackup } = await import("./backup-verification.server.mjs");
    const id = backupManifestId(data.manifest);
    if (!id) return { status: "invalid" };

    const { backupConfig } = await import("./backup-transport.server.mjs");
    try {
      const config = backupConfig(process.env);
      try {
        return await verifyDriveBackup(id, config);
      } finally {
        config.key.fill(0);
      }
    } catch {
      return { status: "failed" };
    }
  });
