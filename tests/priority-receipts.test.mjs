import test from 'node:test';
import assert from 'node:assert/strict';
import {runBackupCycle} from '../src/lib/backups/backup-cycle.server.mjs';
import {BACKUP_TABLES} from '../src/lib/backups/backup-snapshot.server.mjs';
import {sendMultipartBackup} from '../src/lib/backups/backup-multipart.server.mjs';

for(const mode of ['before','after','ambiguous']){
 test('receipt response lost '+mode,async()=>{
  let row, reads=0, writes=0, uploads=0, snapshots=0;
  const journal={
   attempts:async()=>{if(++reads===2 && mode==='ambiguous')throw Error('network');return row?[row]:[]},
   claim:async id=>{row={id,status:'running'};return true},
   change:async(id,status,detail)=>{
    if(status==='stored' && ++writes===1){
      if(mode!=='before')row={id,status,detail};
      throw Error('response lost');
    }
    row={id,status,detail};
   },publish:async()=>{}
  };
  const run=phase=>runBackupCycle({phase,now:new Date('2026-12-25T10:00:00Z'),journal,config:{key:Buffer.alloc(32,1)},
   snapshot:async()=>{snapshots++;return {tables:Object.fromEntries(BACKUP_TABLES.map(k=>[k,[]]))}},
   upload:async()=>{uploads++;return {parts:['x'],manifestHash:'a'.repeat(64)}}});
  assert.equal((await run('principal')).status,mode==='ambiguous'?'attempt_failed':'stored');
  assert.equal((await run('retry')).status,'verified');
  assert.deepEqual([snapshots,uploads,writes],[1,1,mode==='before'?2:1]);
 });
}
test('manifest must not reuse a part identifier',async()=>{
 await assert.rejects(sendMultipartBackup({example:true},{},async()=>({id:'one',name:'example'}),true),/manifest/i);
});
