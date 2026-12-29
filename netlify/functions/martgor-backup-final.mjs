import { scheduledJobsAllowed } from "../../src/integrations/supabase/environment.server.ts";
import { scheduledBackup } from "../../src/lib/backups/backup-cycle.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

async function alert() {
  const { notifyBackupFailure } = await import("../../src/lib/notify/notify.server.ts");
  return notifyBackupFailure({ urgent: true });
}

export default function (_request, context) {
  if (!scheduledJobsAllowed(context?.deploy?.context)) return Response.json({ok:true,disabled:true});
  return scheduledBackup("final", context, supabaseAdmin, alert);
}
export const config = { schedule: "0 11 * * *" };
