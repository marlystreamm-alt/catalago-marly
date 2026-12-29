import test from "node:test";
import assert from "node:assert/strict";
import {buildClientHistories,recentClientAssignment} from "../src/lib/customer/client-history.ts";
const contact=(id,whatsapp)=>({id,module:"clients",title:id,status:"active",data:{whatsapp},createdAt:"2026-09-01",updatedAt:"2026-09-01",version:1});
test("client history joins web purchases by ID and leaves phone-only matches unassigned, without duplicating stock",()=>{
 const records=[contact("web","8441111111"),contact("cyber","8442222222"),contact("manual","8443333333")];
 const data={accounts:[{id:"a",client_id:"web"}],purchases:[{id:"p",client_id:"web",stock_id:"s",title:"Netflix",created_at:"2026-11-10",amount_cents:5000}],stock:[{id:"s",related_order_id:"p",client_whatsapp:"8441111111",delivered_on:"2026-11-10"},{id:"m",client_whatsapp:"8443333333",delivered_on:"2026-11-12",platform:"Disney"}],released:[],orders:[{id:"c",source_key:"cyberdocsmx_bot",whatsapp:"528442222222",status:"completed",service_name:"Prime",delivered_on:"2026-11-20"}],replacements:[{purchase_id:"p",report_id:"r",created_at:"2026-11-18"}]};
 const histories=buildClientHistories(records,data);
 assert.deepEqual([...histories.get("web").origins],["web"]);
 assert.equal(histories.get("web").rows.length,2);
 assert.deepEqual([...histories.get("cyber").origins],["manual"]);
 assert.deepEqual([...histories.get("manual").origins],["manual"]);
 assert.equal(histories.get("manual").rows.length,0);
});
test("inactivity is one calendar month without assignment, not last recharge or report",()=>{
 const row=(date,kind,detail="Entregado")=>({id:"x",title:"Cuenta",date,kind,detail});
 assert.equal(recentClientAssignment("2026-09-01",[row("2026-10-28","Cuenta entregada")],"2026-11-28"),true);
 assert.equal(recentClientAssignment("2026-09-01",[row("2026-10-27","Cuenta entregada"),row("2026-11-27","Reporte")],"2026-11-28"),false);
 assert.equal(recentClientAssignment("2026-11-15",[],"2026-11-28"),true);
 assert.equal(recentClientAssignment("2026-09-01",[row("2026-11-27","Pedido Cyberdoc","Pendiente")],"2026-11-28"),false);
});

test("similar names and shared phone numbers never merge unrelated client histories",()=>{
 const one={...contact("one","8441111111"),title:"María López"};
 const two={...contact("two","8442222222"),title:"María López"};
 const three={...contact("three","8443333333"),title:"Ana Díaz"};
 const four={...contact("four","8443333333"),title:"Pedro Díaz"};
 const data={accounts:[{id:"a1",client_id:"one"},{id:"a2",client_id:"two"}],purchases:[],stock:[],released:[],
  orders:[
   {id:"different-phone",source_key:"cyberdocsmx_bot",whatsapp:"8442222222",client_name:"María López",status:"completed",service_name:"Prueba",created_at:"2026-11-20"},
   {id:"unknown-phone",source_key:"cyberdocsmx_bot",whatsapp:"",client_name:"María López",status:"completed",service_name:"Prueba",created_at:"2026-11-20"},
   {id:"shared-phone",source_key:"cyberdocsmx_bot",whatsapp:"8443333333",client_name:"",status:"completed",service_name:"Prueba",created_at:"2026-11-20"},
   {id:"shared-named",source_key:"cyberdocsmx_bot",whatsapp:"8443333333",client_name:"Ana Díaz",status:"completed",service_name:"Prueba",created_at:"2026-11-20"},
  ],replacements:[]};
 const histories=buildClientHistories([one,two,three,four],data);
 assert.equal(histories.size,4);
 assert.deepEqual(histories.get("one").accounts.map(a=>a.id),["a1"]);
 assert.deepEqual(histories.get("two").accounts.map(a=>a.id),["a2"]);
 assert.deepEqual(histories.get("two").rows.map(r=>r.id),[]);
 assert.deepEqual(histories.get("three").rows.map(r=>r.id),[]);
 assert.equal(histories.get("one").rows.length,0);
 assert.equal(histories.get("four").rows.length,0);
});

test("a released purchase keeps its original sale while the reused stock belongs to the next client", () => {
 const records=[contact("first","8441111111"),contact("second","8442222222")];
 const data={accounts:[],purchases:[
  {id:"old",client_id:"first",stock_id:"unit",title:"ViX",created_at:"2026-11-10",amount_cents:7500,expires_on:"2026-11-28"},
  {id:"next",client_id:"second",stock_id:"unit",title:"ViX",created_at:"2026-11-29",amount_cents:8500,expires_on:"2026-12-29"},
 ],stock:[{id:"unit",related_order_id:"next",renewal_status:"Renovado",expires_on:"2027-01-29"}],
 released:[{id:"archive",stock_id:"unit",related_order_id:"old",client_whatsapp:"8441111111",delivered_on:"2026-11-10",expires_on:"2026-12-10",sale_price:75}],orders:[],replacements:[]};
 const histories=buildClientHistories(records,data);
 assert.deepEqual(histories.get("first").rows.map(({id,detail,amount,expires})=>({id,detail,amount,expires})),
  [{id:"purchase:old",detail:"Cuenta liberada",amount:75,expires:"2026-12-10"}]);
 assert.deepEqual(histories.get("second").rows.map(({id,detail,amount,expires})=>({id,detail,amount,expires})),
  [{id:"purchase:next",detail:"Renovado",amount:85,expires:"2027-01-29"}]);
});

test("explicit request beats phone, unknown deliveries are retained at source only",()=>{
 const a=contact("a","8441111111"),b=contact("b","8442222222");
 const req={id:"req",module:"requests",status:"completed",data:{clientId:"a",shopId:"main"},createdAt:"2026-12-05"};
 const stock=["req","unknown"].map(id=>({id,related_order_id:id,platform:"demo",client_whatsapp:b.data.whatsapp,delivered_on:"2026-12-05",sale_price:80}));
 const data={accounts:[],purchases:[],stock,orders:[],released:[],replacements:[]};
 const h=buildClientHistories([a,b,req],data);
 assert.equal(h.get("a").rows.length,1);assert.equal(h.get("b").rows.length,0);
 assert.equal(h.get("a").rows[0].amount,80);assert.equal(data.stock.length,2);
});
