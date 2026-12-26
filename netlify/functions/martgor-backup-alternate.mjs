import { startBackup } from "../../src/lib/backups/background.server.mjs";
import { supabaseAdmin } from "../../src/integrations/supabase/client.server.ts";

export default function (_request, context) {
  return startBackup("alternate", context, supabaseAdmin);
}
export const config = { schedule: "0 10 * * *" };
