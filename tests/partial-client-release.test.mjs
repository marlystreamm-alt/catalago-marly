import test from "node:test";
import assert from "node:assert/strict";
import {recoverySearch,validConfirmationId} from "../src/lib/customer/identity-policy.ts";
import {ownReceiptIds,projectOwnDeliveries} from "../src/lib/customer/own-history.ts";
import {reportClients,reportCsv} from "../src/lib/customer/client-report.ts";
test("router retains confirmation for email and rejects malformed/bare queries without downgrade",()=>{
 const id=crypto.randomUUID();assert.equal(recoverySearch({confirmar:id}).confirmar,id);
 assert.equal(validConfirmationId(id),true);for(const invalid of ["",true,["a"],"not-a-uuid"])assert.equal(validConfirmationId(recoverySearch({confirmar:invalid}).confirmar),false);
 assert.equal(recoverySearch({}).confirmar,undefined);
});
test("prior deliveries require explicit contact and shop and deduplicate stock reuse, including archive",()=>{
 const receipt=(id,clientId,shopId)=>({id,module:"requests",status:"completed",data:{clientId,shopId}});
 const ids=ownReceiptIds([receipt("yes","a","main"),receipt("no","b","main"),receipt("else","a","other")],"a",null);
 assert.deepEqual([...ids],["yes"]);
 const row={id:"unit",business_id:null,related_order_id:"yes",platform:"Ficticio",account_type:"Perfil",delivered_on:"2026-11-01",expires_on:"2026-11-26",sale_price:60,secret:"must not leak"};
 const result=projectOwnDeliveries([row,{...row,id:"other",related_order_id:"no"},{...row,id:"foreign",business_id:"other"}],[{...row,id:"archive",stock_id:"unit"}],ids,new Set(),null);
 assert.equal(result.length,1);assert.equal(result[0].status,"Entrega anterior");assert.ok(!JSON.stringify(result).includes("must not leak"));
 assert.equal(projectOwnDeliveries([row],[],ids,new Set(["yes"]),null).length,0);
});
test("client report isolates shop, supports date and expiry filters and formula-safe CSV",()=>{
 const client=(id,title,shopId)=>({id,title,module:"clients",status:"active",data:{shopId}});
 const contacts=[client("a","=Ficticio","main"),client("b","Segundo","main"),client("c","Otro negocio","other")];
 const hist=new Map([["a",{rows:[{id:"sale",title:"Servicio",kind:"Compra web",date:"2026-12-24",expires:"2027-01-18",amount:60,detail:"secret"}]}],["c",{rows:[{id:"outside",title:"Prohibido",kind:"Compra web",date:"2026-12-24",amount:10}]}]]);
 const wallet=[{id:"p",client_id:"a",amount_cents:-6000,kind:"purchase",created_at:"2026-12-24"},{id:"r",client_id:"a",amount_cents:10000,kind:"recharge",created_at:"2026-12-24"},{id:"foreign",client_id:"c",amount_cents:25000,kind:"credit",created_at:"2026-12-24"}];
 const f={client:"",from:"2026-12-24",to:"2026-12-24",kind:"",dateField:"activity"};
 const r=reportClients(contacts,hist,wallet,f);
 assert.equal(r.rows.length,3);assert.equal(r.balances.size,2);assert.equal(r.balances.get("a").balance,40);
 const csv=reportCsv(r.rows);assert.ok(csv.includes("'=Ficticio"));assert.doesNotMatch(csv,/Prohibido|secret|Otro negocio/);
 assert.equal(reportClients(contacts,hist,wallet,{...f,client:"a",dateField:"expiry",from:"2027-01-01",to:"2027-01-31"}).rows.length,1);
});
