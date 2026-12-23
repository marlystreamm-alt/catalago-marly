import {approvedPhase} from "../../src/lib/backups/background.server.mjs";
import {backupConfig} from "../../src/lib/backups/backup-transport.server.mjs";
import {scheduledBackup} from "../../src/lib/backups/backup-cycle.server.mjs";

export default async function(request,context){
  if(context?.deploy?.context!=="production"||process.env.MA2_BACKGROUND_BACKUP!=="enabled"||
     process.env.MA2_BACKUP_MODE!=="live"||request.method!=="POST")return;
  const tag=request.headers.get("x-ma2-proof")||"";
  if(!/^[0-9a-f]{64}$/.test(tag)||Number(request.headers.get("content-length"))>64)return;
  const phase=approvedPhase(await request.text(),tag,backupConfig(process.env).key);
  if(!phase)return;
  const {supabaseAdmin}=await import("../../src/integrations/supabase/client.server.ts");
  const result=await scheduledBackup(phase,context,supabaseAdmin);
  if(!result.ok)throw Error("Backup worker unavailable");
}
