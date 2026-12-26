import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const read=p=>readFile(new URL("../src/lib/"+p,import.meta.url),"utf8");
const compile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const asURL=js=>"data:text/javascript;base64,"+Buffer.from(js).toString("base64");
test("mailbox proof requires matching user, confirmed address and recent magic link",async()=>{
 const user={id:crypto.randomUUID(),email:"demo@example.test",email_confirmed_at:"2026-12-23"};
 const claims={sub:user.id,email:user.email,session_id:crypto.randomUUID(),amr:[{method:"magiclink",timestamp:Math.floor(Date.now()/1000)}]};
 globalThis.ma2MockIdentity={auth:{getUser:()=>({data:{user}}),getClaims:()=>({data:{claims}})}};
 const source=compile(await read("customer/identity.server.ts"))
  .replace('"@/lib/workspace/operations.server"',JSON.stringify(asURL("export const opsDB=()=>globalThis.ma2MockIdentity")))
  .replace('"./main-admin.server"',JSON.stringify(asURL("export const mainAdminEmail=()=>'admin@example.test'")))
  .replace('"./identity-policy"',JSON.stringify(asURL(compile(await read("customer/identity-policy.ts")))));
 const {verifiedCustomerIdentity}=await import(asURL(source));
 const verify=()=>verifiedCustomerIdentity("mock","otp");
 assert.equal((await verify()).email,user.email);
 claims.email="different@example.test";await assert.rejects(verify);
 claims.email=user.email;user.email_confirmed_at=null;await assert.rejects(verify);
 user.email_confirmed_at="confirmed";claims.amr[0].timestamp-=1000;await assert.rejects(verify);
 delete globalThis.ma2MockIdentity;
});
test("worker stays idle by default and only acknowledges positive push acceptance",async()=>{
 const src=await read("notify/notify.server.ts");
 const worker=compile(src.slice(src.indexOf("export async function plannerReminders")));
 const mock=`const {loadSettings,admin,sendPushPayload}=globalThis.fakeMA2;
 const withinSchedule=()=>true;`;
 let scenario;let sends=0;const calls=[];let response="No se pudo entregar el push";
 globalThis.fakeMA2={loadSettings:()=>({enabled:true,channelPush:true}),
   admin:()=>({rpc:(name,args)=>{calls.push([name,args]);if(args&&scenario)return scenario();return {data:args?1:[{claim:"sample",qty:1}]}}}),
   sendPushPayload:()=>{sends++;if(response===null)throw Error("offline");return response;}};
 const {plannerReminders}=await import(asURL(mock+worker));
 const before={...process.env};
 try{
  process.env.MA2_PLANNER=process.env.MA2_PLANNER_REMINDERS="enabled";
  delete process.env.MA2_AUTO_NOTIFICATIONS;
  await plannerReminders();assert.equal(calls.length,0);
  process.env.MA2_AUTO_NOTIFICATIONS="enabled";
  await assert.rejects(plannerReminders);assert.equal(calls.at(-1)[1].p_accepted,false);
  response=null;await assert.rejects(plannerReminders);assert.equal(calls.at(-1)[1].p_accepted,false);
  response="Push enviado a 0 dispositivo(s)";
  await assert.rejects(plannerReminders);assert.equal(calls.at(-1)[1].p_accepted,false);
  response="Push enviado a 1 dispositivo(s)";await plannerReminders();assert.equal(calls.at(-1)[1].p_accepted,true);
  for(const mode of ["network","rpc","stale","down"]){
    const beforeSend=sends;let receipts=0;
    scenario=()=>{receipts++;
      if(mode==="stale")return {data:0};
      if(mode==="down"||receipts===1){
        if(mode==="rpc")return {error:true};
        throw Error("network");
      }
      return {data:1};
    };
    if(mode==="stale"||mode==="down")await assert.rejects(plannerReminders);
    else await plannerReminders();
    assert.equal(receipts,mode==="stale"?1:2);
    assert.equal(sends,beforeSend+1);
    assert.ok(calls.slice(-receipts).every(([,a])=>a.p_claim==="sample"&&a.p_accepted===true));
  }
 }finally{delete globalThis.fakeMA2;for(const key of ["MA2_PLANNER","MA2_PLANNER_REMINDERS","MA2_AUTO_NOTIFICATIONS"])if(key in before)process.env[key]=before[key];else delete process.env[key]}
});
