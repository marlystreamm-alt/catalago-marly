import { scheduledBackup } from "../../src/lib/backups/backup-cycle.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

export default function (_request, context) {
  return scheduledBackup("alternate", context, supabaseAdmin);
}
export const config = { schedule: "0 10 * * *" };
