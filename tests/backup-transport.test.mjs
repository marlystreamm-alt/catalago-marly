import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { backupConfig, sendBackup } from '../src/lib/backups/backup-transport.server.mjs';
import { decryptBackup } from '../src/lib/backups/backup-crypto.server.mjs';
const env = {MA2_BACKUP_ENCRYPTION_KEY:randomBytes(32).toString('base64'), MA2_BACKUP_AUTH_TOKEN:randomBytes(32).toString('hex'), MA2_BACKUP_WEBHOOK_URL:'https://script.google.com/macros/s/test/exec'};
const config = backupConfig(env);
const payload = {kind:'synthetic-test', rows:[{id:1,name:'FICTICIO'}]};
const ok = () => Response.json({ok:true,id:'test-id',nombre:'MARTGOR_test.enc.json'});
test('encrypts and sends only envelope', async () => {
  const result=await sendBackup(payload,config,async (url,opts)=>{
    assert.equal(url,config.url); assert.equal(opts.method,'POST');
    const body=JSON.parse(opts.body);
    assert.equal(body.token,config.token);
    assert.ok(!opts.body.includes('FICTICIO'));
    assert.deepEqual(decryptBackup(body.backup,config.key),payload);
    return ok();
  });
  assert.equal(result.id,'test-id');
});
test('rejects bad configuration',()=>{
  assert.throws(()=>backupConfig({...env,MA2_BACKUP_WEBHOOK_URL:'https://example.com/exec'}));
  assert.throws(()=>backupConfig({...env,MA2_BACKUP_AUTH_TOKEN:''}));
  assert.throws(()=>backupConfig({...env,MA2_BACKUP_ENCRYPTION_KEY:'invalid'}));
});
test('rejects receiver failure',async()=>assert.rejects(sendBackup(payload,config,async()=>Response.json({ok:false}))));
test('follows Google output redirect without secrets',async()=>{
  let calls=0;
  await sendBackup(payload,config,async(url,opts)=>{
    if(++calls===1)return new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?test=1'}});
    assert.equal(opts.method,'GET');assert.equal(opts.body,undefined);assert.equal(opts.headers,undefined);
    return ok();
  });
  assert.equal(calls,2);
});
test('rejects foreign redirects',async()=>assert.rejects(sendBackup(payload,config,async()=>new Response(null,{status:302,headers:{location:'https://example.com/'}}))));
