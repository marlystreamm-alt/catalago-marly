// Run with node --experimental-test-module-mocks --import tsx --test tests/customer-invitation-flow.integration.mjs
import test, {mock} from "node:test";
import assert from "node:assert/strict";
import {customerMatches} from "../src/lib/customer/password.server.ts";
import {readInvitation,proofCookie} from "../src/lib/customer/invitation-proof.server.ts";
import {invitationText} from "../src/lib/customer/invitation.ts";

process.env.MA2_SESSION_SECRET=crypto.randomUUID();
process.env.MA2_INVITATIONS="enabled";
const email="test@example.test",password="SoloPrueba123",token="c".repeat(64);
const client={id:crypto.randomUUID(),version:1,module:"clients",status:"active",data:{shopId:"main",whatsapp:"8100000000"}};
const cookies=new Map();
let pending, sent, call, verified=email;
const db={
 from(table){
  const q={update:r=>{Object.assign(pending,r);return q;},select:()=>q,eq:()=>q,is:()=>q,gt:()=>q,
   maybeSingle:()=>({data:table==="ma2_customer_invitations"?{client_id:client.id,client_version:1,token_hash:"d".repeat(64),expires_at:new Date(Date.now()+900000).toISOString()}:table==="ma2_activation_requests"?pending:null}),
   upsert:r=>{pending=r;return {};}};
  return q;
 },
 auth:{signInWithOtp:r=>{sent=r;return {};}},
 rpc:(name,r)=>{
  if(name==="ma2_issue_customer_invite"){assert.equal(r.p_client,client.id);assert.equal(r.p_version,client.version);return {data:new Date(Date.now()+86400000).toISOString()};}
  assert.equal(name,"ma2_confirm_activation");call=r;return {data:crypto.randomUUID()};
 }
};
const stub=(id,namedExports)=>mock.module(id,{namedExports});
stub("../src/integrations/supabase/environment.ts",{getPublicConnection:()=>({mode:"test",url:"http://127.0.0.1:54321",appOrigin:"http://localhost:3000",callback:"http://localhost:3000/recuperar-acceso",key:"sb_publishable_fixture"})});
stub("@tanstack/react-start",{createServerFn:()=>({handler:fn=>fn,validator:parse=>({handler:fn=>({data})=>fn({data:parse(data)})})})});
stub("@tanstack/react-start/server",{setResponseHeader:()=>{},setCookie:(k,v,o)=>cookies.set(k,{v,o}),getCookie:k=>cookies.get(k)?.v,deleteCookie:k=>cookies.delete(k)});
stub("../src/lib/workspace/operations.server.ts",{opsDB:()=>db,hashToken:()=>"d".repeat(64),readRecord:async id=>{assert.equal(id,client.id);return client;}});
stub("../src/lib/notify/notify.server.ts",{requireAdminCode:()=>({})});
stub("../src/lib/customer/customer.server.ts",{customerThrottle:()=>{}});
stub("../src/lib/customer/main-admin.server.ts",{mainAdminEmail:()=>"admin@example.test"});
stub("../src/lib/customer/identity.server.ts",{verifiedCustomerIdentity:async(t,m)=>{
 assert.equal(m,"otp");if(!verified)throw Error("unverified");return {email:verified,sessionId:crypto.randomUUID()};
}});
const {activateCustomerInvitation,manageCustomerInvitation}=await import("../src/lib/customer/invitation.functions.ts");
const {customerConfirmInvitation}=await import("../src/lib/customer/identity.functions.ts");
const start=async(selected=email)=>{
 const result=await activateCustomerInvitation({data:{email:selected,password,token}});
 if(typeof result==="string")return result;
 await manageCustomerInvitation({data:{code:"fake-test",clientId:client.id,version:1,action:"approve",receipt:result.receipt}});
 return "sent";
};
test("WhatsApp describes the exact order",()=>{
 assert.match(invitationText("demo"),/correo personal.*elige tu contraseña.*confirma tu correo/);
});
test("different store rejected before sending",async()=>{
 client.data.shopId="other";
 try{assert.equal(await start(),"invalid");assert.equal(sent,undefined);}finally{client.data.shopId="main";}
});
test("email and password first, verified callback consumes original password without a second form",async()=>{
 assert.equal(await start(),"sent");
 assert.equal(pending.client_id,client.id);
 assert.equal(new URL(sent.options.emailRedirectTo).origin,"http://localhost:3000");assert.equal(new URL(sent.options.emailRedirectTo).searchParams.get("confirmar"),pending.request_id);
 const {v,o}=cookies.get(proofCookie);
 assert.ok(o.httpOnly&&o.secure&&o.maxAge===900&&o.sameSite==="lax");
 assert.ok(!JSON.stringify([v,sent,pending]).includes(password));
 const data={accessToken:"x".repeat(80),requestId:pending.request_id};
 verified=null;
 await assert.rejects(customerConfirmInvitation({data}),/unverified/);
 verified=email;
 assert.equal(call,undefined);
 assert.equal((await customerConfirmInvitation({data})).status,"done");
 assert.equal(call.p_email,email);assert.equal(call.p_request,pending.request_id);
 assert.ok(await customerMatches(password,call.p_salt,call.p_hash));
 assert.ok(!cookies.has(proofCookie));
});
test("mismatched, modified, expired and absent proofs cannot supply credentials",async()=>{
 await start();
 const {v}=cookies.get(proofCookie),id=pending.request_id;
 for(const args of [[v,id,"other@example.test"],[v,crypto.randomUUID(),email],["",id,email],[(v[0]==="A"?"B":"A")+v.slice(1),id,email]])
  assert.equal(await readInvitation(...args),null);
 const clock=mock.method(Date,"now",()=>new Date().getTime()+901000);
 try{assert.equal(await readInvitation(v,id,email),null);}finally{clock.mock.restore();}
});
test("separate browser needs a password from the verified mailbox owner",async()=>{
 await start();cookies.clear();call=undefined;
 const data={accessToken:"x".repeat(80),requestId:pending.request_id};
 assert.equal((await customerConfirmInvitation({data})).status,"password");
 assert.equal(call,undefined);
 assert.equal((await customerConfirmInvitation({data:{...data,password}})).status,"done");
 assert.ok(await customerMatches(password,call.p_salt,call.p_hash));
});

test("the invitee may choose their email without a recorded contact address",async()=>{
 const chosen="chosen@example.test";
 sent=undefined;
 assert.equal(await start(chosen),"sent");
 assert.equal(sent.email,chosen);assert.equal(pending.email,chosen);
 assert.equal(pending.client_id,client.id);
});
test("a different verified mailbox cannot confirm the chosen address",async()=>{
 await start();call=undefined;verified="other@example.test";
 try{await assert.rejects(customerConfirmInvitation({data:{accessToken:"x".repeat(80),requestId:pending.request_id}}),/venció o no coincide/);assert.equal(call,undefined);}
 finally{verified=email;}
});
test("admin can issue with no pre-recorded email",async()=>{
 const invite=await manageCustomerInvitation({data:{code:"fake-test",clientId:client.id,version:1,action:"issue"}});
 assert.match(invite.link,/http:\/\/localhost:3000\/activar-cuenta#invitacion=[a-f0-9]{64}$/);
 assert.equal(invite.phone,"528100000000");
});
test("runtime pause denies redeem and callback before contacting identity or data",async()=>{
 process.env.MA2_INVITATIONS="paused";
 try{assert.equal(await start(),"invalid");await assert.rejects(customerConfirmInvitation({data:{accessToken:"x".repeat(80),requestId:pending.request_id}}),/pausadas/);}
 finally{process.env.MA2_INVITATIONS="enabled";}
});
