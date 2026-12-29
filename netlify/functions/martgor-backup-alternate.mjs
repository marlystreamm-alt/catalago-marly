import { scheduledJobsAllowed } from "../../src/integrations/supabase/environment.server.ts";
import { scheduledBackup } from "../../src/lib/backups/backup-cycle.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

export default function (_request, context) {
  if (!scheduledJobsAllowed(context?.deploy?.context)) return Response.json({ok:true,disabled:true});
  return scheduledBackup("alternate", context, supabaseAdmin);
}
export const config = { schedule: "0 10 * * *" };
