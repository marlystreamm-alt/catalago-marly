// Actual invitation service and cookie/password crypto, with network/DB providers mocked.
// Runs without npm installation on Node >=22.15 (native TS/hooks).
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash,randomUUID } from "node:crypto";

const src = new URL("../src/",import.meta.url).href;
const fixtureKey=Symbol.for("ma2-self-email-core-fixture");
const fixture=globalThis[fixtureKey]={};
const provider = (methods) => {
 const code=Object.keys(methods).map(n=>`export const ${n}=(...args)=>globalThis[Symbol.for("ma2-self-email-core-fixture")].${n}(...args);`).join("\n");
 return {url:"data:text/javascript,"+encodeURIComponent(code),shortCircuit:true};
};
const modules = new Map([
 ["@tanstack/react-start/server",["setCookie","getCookie","deleteCookie","setResponseHeader"]],
 ["lib/notify/notify.server.ts",["requireAdminCode"]],
 ["lib/workspace/operations.server.ts",["hashToken","opsDB","readRecord"]],
 ["lib/customer/customer.server.ts",["customerThrottle"]],
 ["lib/customer/main-admin.server.ts",["mainAdminEmail"]],
 ["lib/customer/identity.server.ts",["verifiedCustomerIdentity"]],
 ["integrations/supabase/environment.ts",["getPublicConnection"]],
]);
const hooks=registerHooks({
 resolve(specifier,context,next){
  if(specifier==="@tanstack/react-start/server")return provider(Object.fromEntries(modules.get(specifier).map(k=>[k,1])));
  let u;
  if(specifier.startsWith("@/"))u=new URL(specifier.slice(2),src);
  else if(specifier.startsWith(".")&&context.parentURL?.startsWith(src))u=new URL(specifier,context.parentURL);
  if(u?.href.startsWith(src)){
   if(!u.pathname.endsWith(".ts")&&!u.pathname.endsWith(".mjs"))u=new URL(u.href+".ts");
   const name=u.href.slice(src.length),keys=modules.get(name);
   if(keys)return provider(Object.fromEntries(keys.map(k=>[k,1])));
   return next(u.href,context);
  }
  return next(specifier,context);
 }
});
const {manageInvitation,redeemInvitation,confirmInvitation}=await import("../src/lib/customer/invitation.server.ts");
const {invitationToken}=await import("../src/lib/customer/invitation.ts");
const {customerMatches}=await import("../src/lib/customer/password.server.ts");
const {proofCookie}=await import("../src/lib/customer/invitation-proof.server.ts");
const {CUSTOMER_INVITATIONS_PERMITTED}=await import("../src/lib/customer/invitation-release-policy.ts");
process.env.MA2_SESSION_SECRET=randomUUID(); // generated test-only
process.env.MA2_INVITATIONS="enabled";
const chosen="cliente@example.test", password="PruebaPersonal123";
const digest=t=>createHash("sha256").update(t).digest("hex");
let client,invite,pending,accounts,mail,cookies,verified,adminAllowed,consumed,contactsCreated;
function reset(){
 client={id:randomUUID(),version:1,module:"clients",status:"active",data:{shopId:"main",whatsapp:"8100000000"}};
 invite=null;pending=null;accounts=[];mail=[];cookies=new Map();verified=chosen;adminAllowed=true;consumed=null;contactsCreated=0;
 process.env.MA2_INVITATIONS="enabled";
}
reset();
function query(table){
 let predicates=[],change;
 const rows=()=>table==="ma2_customer_invitations"?[invite].filter(Boolean):table==="ma2_activation_requests"?[pending].filter(Boolean):table==="ma2_customer_accounts"?accounts:[];
 const q={
  select(){return q;},eq(k,v){predicates.push(r=>r[k]===v);return q;},
  is(k,v){predicates.push(r=>r[k]===v);return q;},gt(k,v){predicates.push(r=>r[k]>v);return q;},
  update(value){change=value;return q;},
  async maybeSingle(){const row=rows().find(r=>predicates.every(p=>p(r)));if(change&&row)Object.assign(row,change);return {data:row??null};},
  async upsert(row){assert.equal(table,"ma2_activation_requests");assert.equal(row.client_id,client.id);pending=row;return {};},
  delete(){assert.equal(table,"ma2_customer_invitations");return {eq(k,v){assert.equal(k,"client_id");assert.equal(v,client.id);invite=null;pending=null;return {};}};}
 };
 return q;
}
const db={
 from:query,
 auth:{async signInWithOtp(args){mail.push(args);return {};}},
 async rpc(name,a){
  if(name==="ma2_issue_customer_invite"){
   if(a.p_client!==client.id||a.p_version!==client.version||accounts.some(x=>x.client_id===client.id))return {error:true};
   invite={client_id:client.id,client_version:client.version,token_hash:a.p_digest,expires_at:new Date(Date.now()+864e5).toISOString()};
   return {data:invite.expires_at};
  }
  assert.equal(name,"ma2_confirm_activation");
  // Simulate the unchanged RPC transaction's digest/version/identity/uniqueness gates.
  if(!invite||!pending||invite.client_version!==client.version||invite.expires_at<=new Date().toISOString()||
   pending.expires_at<=new Date().toISOString()||pending.token_hash!==invite.token_hash||pending.request_id!==a.p_request||
   pending.email!==a.p_email||!a.p_session||accounts.some(x=>x.client_id===client.id||x.email===a.p_email&&x.business_id===null))return {error:true};
  const row={id:randomUUID(),client_id:client.id,business_id:null,email:a.p_email,password_hash:a.p_hash,salt:a.p_salt,email_verified_at:new Date().toISOString()};
  accounts.push(row);consumed={...a};pending=null;invite=null;
  return {data:row.id};
 }
};
Object.assign(fixture,{
  getPublicConnection:()=>({mode:"test",url:"http://127.0.0.1:54321",appOrigin:"http://localhost:3000",callback:"http://localhost:3000/recuperar-acceso",key:"sb_publishable_fixture"}),
  opsDB:()=>db,hashToken:digest,readRecord:async id=>{assert.equal(id,client.id);return client;},
  requireAdminCode:async()=>{if(!adminAllowed)throw Error("No autorizado");return {};},
  customerThrottle:async()=>{},mainAdminEmail:()=> "admin@example.test",
  verifiedCustomerIdentity:async(_,method)=>{assert.equal(method,"otp");if(!verified)throw Error("unverified");return {email:verified,sessionId:randomUUID()};},
  setResponseHeader:()=>{},setCookie:(k,v,o)=>cookies.set(k,{v,o}),getCookie:k=>cookies.get(k)?.v,deleteCookie:k=>cookies.delete(k),
});
const issue=()=>manageInvitation({code:"fake-test",clientId:client.id,version:client.version,action:"issue"});
async function token(){return invitationToken(new URL((await issue()).link).hash);}
const request=(key,email=chosen)=>redeemInvitation({token:key,email,password});
const approve=receipt=>manageInvitation({code:"test",clientId:client.id,version:client.version,action:"approve",receipt});
const activate=async(key,email=chosen)=>{
 const result=await request(key,email);
 if(typeof result==="string")return result;
 await approve(result.receipt);return "sent";
};
const finish=(id,extra={})=>confirmInvitation({accessToken:"x".repeat(80),requestId:id,...extra});
test("admin invites a selected contact without email; issue uses only the stored WhatsApp, version and secret",async()=>{
 reset();const out=await issue();const key=invitationToken(new URL(out.link).hash);assert.equal(new URL(out.link).origin,"http://localhost:3000");
 assert.equal(out.phone,"528100000000");assert.equal(key.length,64);assert.equal(invite.token_hash,digest("ma2:customer-invitation:"+key));
 assert.ok(Date.parse(out.expiresAt)-Date.now()>86390000);assert.equal(mail.length,0);assert.equal(client.data.email,undefined);
});
test("customer chooses a new email even if the old ficha has a different one; verified login is bound to existing id",async()=>{
 reset();client.data.email="historico@example.test";const key=await token();
 assert.equal(await activate(key),"sent");assert.equal(mail[0].email,chosen);
 const req=pending.request_id;assert.equal(new URL(mail[0].options.emailRedirectTo).origin,"http://localhost:3000");assert.equal(new URL(mail[0].options.emailRedirectTo).searchParams.get("confirmar"),req);
 assert.equal(pending.client_id,client.id);assert.equal(accounts.length,0);
 const proof=cookies.get(proofCookie);assert.ok(proof.o.httpOnly&&proof.o.secure&&proof.o.sameSite==="lax"&&proof.o.maxAge===900);
 assert.ok(!JSON.stringify([proof,mail,pending]).includes(password));
 assert.equal((await finish(req)).status,"done");assert.equal(accounts.length,1);assert.equal(accounts[0].client_id,client.id);
 assert.equal(accounts[0].email,chosen);assert.ok(accounts[0].email_verified_at);assert.ok(await customerMatches(password,accounts[0].salt,accounts[0].password_hash));
 assert.equal(client.data.email,"historico@example.test");assert.equal(contactsCreated,0);assert.ok(!cookies.has(proofCookie));
 assert.equal(await activate(key),"invalid");await assert.rejects(finish(req),/venció o no coincide/);
});
test("wrong mailbox or no valid email proof cannot claim the selected client",async()=>{
 reset();await activate(await token());let req=pending.request_id;
 verified="other@example.test";await assert.rejects(finish(req),/venció o no coincide/);assert.equal(accounts.length,0);
 verified=null;await assert.rejects(finish(req),/unverified/);assert.equal(accounts.length,0);
});
test("separate Safari browser needs the customer's own password after OTP",async()=>{
 reset();await activate(await token());const req=pending.request_id;cookies.clear();
 assert.equal((await finish(req)).status,"password");assert.equal(accounts.length,0);
 assert.equal((await finish(req,{password})).status,"done");
 assert.ok(await customerMatches(password,accounts[0].salt,accounts[0].password_hash));
});
test("token not found, expired, revoked or superseded cannot send email",async()=>{
 reset();const old=await token();const key=await token();
 assert.equal(await activate(old),"invalid");
 assert.equal(await activate("f".repeat(64)),"invalid");
 invite.expires_at="2000-01-01T00:00:00.000Z";assert.equal(await activate(key),"invalid");
 const current=await token();await manageInvitation({code:"fake",clientId:client.id,version:client.version,action:"revoke"});
 assert.equal(await activate(current),"invalid");assert.equal(mail.length,0);
});
test("contact moved to another shop or changed version invalidates activation",async()=>{
 reset();const key=await token();client.data.shopId="another-store";
 await assert.rejects(issue(),/Cliente no disponible/);assert.equal(await activate(key),"invalid");
 client.data.shopId="main";client.version++;assert.equal(await activate(key),"invalid");assert.equal(mail.length,0);
 const key2=await token();await activate(key2);const req=pending.request_id;client.version++;
 await assert.rejects(finish(req),/venció o no coincide/);assert.equal(accounts.length,0);
});
test("already linked contact or occupied/reserved email blocked before mail; no account overwritten",async()=>{
 reset();const key=await token();
 for(const email of ["admin@example.test","cyberdoc123@martgor.shop","luna123@martgor.shop"])assert.equal(await activate(key,email),"occupied");
 accounts.push({id:randomUUID(),client_id:randomUUID(),business_id:null,email:chosen});
 assert.equal(await activate(key),"occupied");assert.equal(mail.length,0);
 accounts[0].client_id=client.id;accounts[0].email="other@example.test";
 assert.equal(await activate(key),"occupied");assert.equal(mail.length,0);
 await assert.rejects(issue(),/ya tiene acceso/);
});
test("replacing a pending request binds OTP to the latest chosen address/request",async()=>{
 reset();const key=await token();await activate(key);const old=pending.request_id;
 const other="nuevo@example.test";await activate(key,other);const req=pending.request_id;
 verified=chosen;await assert.rejects(finish(old),/venció o no coincide/);
 verified=other;assert.equal((await finish(req)).status,"done");assert.equal(accounts[0].email,other);
});
test("admin authorization and runtime pause prevent issuance or activation",async()=>{
 reset();adminAllowed=false;await assert.rejects(issue(),/No autorizado/);assert.equal(invite,null);
 adminAllowed=true;const key=await token();process.env.MA2_INVITATIONS="paused";
 assert.equal((await issue()).paused,true);assert.equal(await activate(key),"invalid");
 await assert.rejects(finish(randomUUID()),/pausadas/);assert.equal(mail.length,0);
});
test("compiled return refuses issue, redeem and confirm even with the hosting flag enabled",{skip:CUSTOMER_INVITATIONS_PERMITTED},async()=>{
 reset();
 assert.equal(process.env.MA2_INVITATIONS,"enabled");
 assert.equal((await issue()).paused,true);
 assert.equal(await activate("f".repeat(64)),"invalid");
 await assert.rejects(finish(randomUUID()),/pausadas/);
 assert.equal(invite,null);assert.equal(mail.length,0);assert.equal(accounts.length,0);
});
test("forwarded invitation and mailbox alone cannot activate; wrong, stale and replayed receipts fail",async()=>{
 reset();const key=await token(),first=await request(key);
 assert.equal(mail.length,0);assert.ok(pending.token_hash!==invite.token_hash);
 await assert.rejects(finish(pending.request_id,{password}),/venció/);
 adminAllowed=false;await assert.rejects(approve(first.receipt),/No autorizado/);adminAllowed=true;
 await assert.rejects(approve(first.receipt.replace(chosen,"wrong@example.test")));
 const next=await request(key);await assert.rejects(approve(first.receipt));
 assert.equal(mail.length,0);assert.equal(accounts.length,0);
 await approve(next.receipt);await assert.rejects(approve(next.receipt));
 assert.equal(mail.length,1);
});
test("approval fails on revoked, expired or foreign contact",async()=>{
 reset();const first=await request(await token());client.data.shopId="foreign";
 await assert.rejects(approve(first.receipt));client.data.shopId="main";
 pending.expires_at="2000-01-01T00:00:00Z";await assert.rejects(approve(first.receipt));
 const second=await request(await token());await issue();await assert.rejects(approve(second.receipt));assert.equal(mail.length,0);
});
test.after(()=>{hooks.deregister();delete globalThis[fixtureKey];});
