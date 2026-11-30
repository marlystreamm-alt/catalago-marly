import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { packBackup,recoverBackup,sendMultipartBackup,recoverEncryptedBackup } from '../src/lib/backups/backup-multipart.server.mjs';
import { encryptBackup } from '../src/lib/backups/backup-crypto.server.mjs';
const payload={kind:'synthetic-test',rows:[{id:1,data:randomBytes(1024).toString('hex')}]};
test('gzip multipart round trip, including reordered parts',()=>{
 const {manifest,parts}=packBackup(payload,64);
 assert.ok(parts.length>1);
 assert.deepEqual(recoverBackup(manifest,[...parts].reverse()),payload);
});
test('missing, duplicate, mixed or corrupted parts fail closed',()=>{
 const {manifest,parts}=packBackup(payload,64);
 assert.throws(()=>recoverBackup(manifest,parts.slice(1)));
 assert.throws(()=>recoverBackup(manifest,[parts[0],...parts.slice(0,-1)]));
 assert.throws(()=>recoverBackup(manifest,[{...parts[0],batch:'different'},...parts.slice(1)]));
 assert.throws(()=>recoverBackup(manifest,[{...parts[0],data:'AAAA'},...parts.slice(1)]));
});
test('manifest only sent after parts, encrypted recovery works',async()=>{
 const key=randomBytes(32), stored=[];
 const receipt=await sendMultipartBackup(payload,{key},async p=>{
  stored.push(encryptBackup(p,key));
  return {id:'file-'+stored.length,name:'MARTGOR_test.enc.json'};
 });
 assert.equal(receipt.id,'file-'+stored.length);
 assert.deepEqual(recoverEncryptedBackup(stored.at(-1),stored.slice(0,-1),key),payload);
});
test('failed upload never writes completion manifest',async()=>{
 const kinds=[];
 await assert.rejects(sendMultipartBackup(payload,{},async p=>{kinds.push(p.kind);throw new Error('offline')}));
 assert.deepEqual(kinds,['martgor-backup-part']);
});
test('worst-case part remains below Apps Script ciphertext limit',()=>{
 const {parts}=packBackup({data:randomBytes(5*1024*1024).toString('base64')});
 assert.ok(parts.length>1);
 for(const p of parts)assert.ok(encryptBackup(p,randomBytes(32)).ciphertext.length<=10000000);
});
