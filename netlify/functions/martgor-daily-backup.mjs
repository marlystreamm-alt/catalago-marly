import { backupConfig } from '../../src/lib/backups/backup-transport.server.mjs';
import { sendMultipartBackup } from '../../src/lib/backups/backup-multipart.server.mjs';
import { readSnapshot } from '../../src/lib/backups/backup-snapshot.server.mjs';
import { supabaseAdmin } from '../../src/integrations/supabase/client.server.ts';

export default async function () {
  // Production only; absent mode disables all operations.
  const mode = process.env.MA2_BACKUP_MODE;
  if (process.env.CONTEXT !== 'production' || !['synthetic','live'].includes(mode)) {
    return Response.json({ok:true,disabled:true});
  }
  try {
    const config = backupConfig(process.env);
    const payload = mode === 'synthetic'
      ? {kind:'synthetic-test',createdAt:new Date().toISOString(),rows:[{id:'test',name:'FICTICIO'}]}
      : await readSnapshot(supabaseAdmin);
    const receipt = await sendMultipartBackup(payload, config);
    return Response.json({ok:true,mode,fileId:receipt.id});
  } catch {
    return Response.json({ok:false,error:'Backup failed; verify configuration and receiver'}, {status:500});
  }
}
// 09:00 UTC = 03:00 America/Monterrey.
export const config = { schedule:'0 9 * * *' };
