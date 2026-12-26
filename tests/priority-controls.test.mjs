import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read=f=>readFileSync(f,'utf8');

test('critical backup push succeeds independently from Alexa and fails without acceptance',async()=>{
 const s=read('src/lib/notify/notify.server.ts');
 const fn=s.slice(s.indexOf('export async function notifyBackupFailure'),s.indexOf('async function sendPushPayload'));
 const code=ts.transpileModule(fn,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [channelAlexa,accepted,enabled] of [[false,true,true],[false,true,false],[false,false,true],[true,false,true]]){
  const fixture='const process={env:{MA2_AUTO_NOTIFICATIONS:'+(enabled?'"enabled"':'undefined')+'}}; export let called=0; const notifyAlexaEvent=()=>{called++;return Promise.resolve({ok:true})};const loadSettings=async()=>({enabled:true,channelPush:true,channelAlexa:'+channelAlexa+'});const sendPushPayload=async()=>'+JSON.stringify(accepted?'Push enviado a 1 dispositivo(s)':'fallo')+';';
  const m=await import('data:text/javascript;base64,'+Buffer.from(fixture+code).toString('base64'));
  assert.equal(await m.notifyBackupFailure({urgent:true}),accepted);
  assert.equal(m.called,Number(channelAlexa));
 }
});
