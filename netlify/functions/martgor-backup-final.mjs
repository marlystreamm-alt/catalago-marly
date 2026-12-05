import { scheduledBackup } from "../../src/lib/backups/backup-cycle.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

async function alert() {
  const { notifyBackupFailure } = await import("../../src/lib/notify/notify.server.ts");
  return notifyBackupFailure({ urgent: true });
}

export default function (_request, context) {
  return scheduledBackup("final", context, supabaseAdmin, alert);
}
export const config = { schedule: "0 11 * * *" };
