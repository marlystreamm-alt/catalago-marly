import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../src/lib/workspace/corrections.server.ts',import.meta.url),'utf8');
const stripped=stripTypeScriptTypes(source)
 .replace('import { phoneNumber } from "./model";','const {phoneNumber}=globalThis.mock;')
 .replace('import { readRecords, readRecord, opsDB } from "./operations.server";','const {readRecords,readRecord,opsDB}=globalThis.mock;')
 .replace('import { decryptPayload, encryptPayload, getDeliveryRow } from "@/lib/deliveries/deliveries.server";','const {decryptPayload,encryptPayload,getDeliveryRow}=globalThis.mock;');
const sourceId='11111111-1111-4111-8111-111111111111',targetId='22222222-2222-4222-8222-222222222222',stockId='33333333-3333-4333-8333-333333333333',reqId='44444444-4444-4444-8444-444444444444',reportId='55555555-5555-4555-8555-555555555555';
function make() {
 const current={records:[
 {id:sourceId,module:'clients',title:'Ejemplo duplicado',status:'active',version:1,priceTier:'reseller',creditMode:'automatic',clientReference:'REF-ORIGIN',data:{whatsapp:'525500000001'}},
 {id:targetId,module:'clients',title:'Ejemplo principal',status:'active',version:1,priceTier:'reseller',creditMode:'automatic',clientReference:'REF-DEST',data:{whatsapp:'525500000002'}},
 {id:reqId,module:'requests',status:'completed',version:1,data:{clientId:sourceId,clientReference:'REF-ORIGIN',manualStockId:stockId,deliveryUrl:'example.invalid',amount:'45'}},
 {id:reportId,module:'reports',status:'closed',version:1,supportStockId:stockId,data:{supportClientPhone:'525500000001',clientName:'Ejemplo duplicado'}}],
 stock:[{id:stockId,updated_at:'v1',related_order_id:reqId,protected_delivery_id:reqId,client_whatsapp:'525500000001',client_name:'Ejemplo duplicado'}],
 released:[],docs:{[reqId]:{id:reqId,detail:JSON.stringify({client:'Ejemplo duplicado',whatsapp:'525500000001',token:'fictitious',history:[],status:'active'}),delivery_business_id:null}},
 calls:[]};
 const phoneNumber=v=>{let n=v.replace(/\D/g,'');if(n.length===10)n='52'+n;if(n.length===13&&n.startsWith('521'))n='52'+n.slice(3);return n};
 const opsDB=()=>({from(table){const rows=table==='stock_items'?current.stock:current.released;return{select(){return this},is(){return this},order(){return this},eq(k,v){this.id=v;return this},range(a,b){return{data:rows.slice(a,b+1),error:null}},maybeSingle(){return{data:rows.find(r=>r.id===this.id),error:null}}}},async rpc(name,args){current.calls.push({name,args});return{data:true,error:null}}});
 globalThis.mock={phoneNumber,readRecords:async()=>structuredClone(current.records),readRecord:async id=>structuredClone(current.records.find(r=>r.id===id)),opsDB,encryptPayload:async x=>JSON.stringify(x),decryptPayload:async x=>JSON.parse(x),getDeliveryRow:async id=>structuredClone(current.docs[id])};
 return current;
}
const run=async()=>{const c=make();const f=await import('data:text/javascript;base64,'+Buffer.from(stripped+'\n//'+Math.random()).toString('base64'));return {c,f}};
test('merge prepares all request, report and document changes, preserving doc token and amount',async()=>{const{c,f}=await run();await f.mergeMainClients(sourceId,targetId,1,1);assert.equal(c.calls.length,1);const a=c.calls[0].args;assert.equal(c.calls[0].name,'ma2_merge_main_clients');const req=JSON.parse(a.p_patches.find(x=>x.id===reqId).detail),report=JSON.parse(a.p_patches.find(x=>x.id===reportId).detail),doc=JSON.parse(a.p_docs[0].detail);assert.equal(req.clientId,targetId);assert.equal(req.amount,'45');assert.equal(req.clientReference,'REF-DEST');assert.equal(report.supportClientPhone,'525500000002');assert.equal(doc.client,'Ejemplo principal');assert.equal(doc.token,'fictitious');assert.equal(a.p_stock_snapshot.length,1);assert.equal(a.p_ops_snapshot.length,4)});
test('merge refuses conflicting request owner',async()=>{const{c,f}=await run();c.records[2].data.clientId=targetId;await assert.rejects(f.mergeMainClients(sourceId,targetId,1,1));assert.equal(c.calls.length,0)});
test('merge refuses another store',async()=>{const{c,f}=await run();c.records[0].data.shopId='shop-other';await assert.rejects(f.mergeMainClients(sourceId,targetId,1,1));assert.equal(c.calls.length,0)});
test('merge refuses missing document',async()=>{const{c,f}=await run();delete c.docs[reqId];await assert.rejects(f.mergeMainClients(sourceId,targetId,1,1));assert.equal(c.calls.length,0)});
test('merge refuses document for another phone',async()=>{const{c,f}=await run();const doc=JSON.parse(c.docs[reqId].detail);doc.whatsapp='525500000009';c.docs[reqId].detail=JSON.stringify(doc);await assert.rejects(f.mergeMainClients(sourceId,targetId,1,1));assert.equal(c.calls.length,0)});
test('merge refuses stale version',async()=>{const{c,f}=await run();await assert.rejects(f.mergeMainClients(sourceId,targetId,2,1));assert.equal(c.calls.length,0)});
test('reverse prepares revocation and preserves original amount/status data',async()=>{const{c,f}=await run();await f.reverseMainDelivery(stockId,'v1');assert.equal(c.calls.length,1);const a=c.calls[0].args;assert.equal(c.calls[0].name,'ma2_reverse_main_delivery');assert.equal(JSON.parse(a.p_document).status,'revoked');assert.equal(JSON.parse(a.p_document).token,'fictitious');assert.equal(JSON.parse(a.p_payload).deliveryUrl,'');assert.equal(JSON.parse(a.p_payload).amount,'45');assert.equal(JSON.parse(a.p_payload).deliveryReverted,'true')});
test('reverse refuses previous reversal or combo',async()=>{const{c,f}=await run();c.records[2].data.deliveryReverted='true';await assert.rejects(f.reverseMainDelivery(stockId,'v1'));delete c.records[2].data.deliveryReverted;c.records[2].data.comboStockIds='[]';await assert.rejects(f.reverseMainDelivery(stockId,'v1'));assert.equal(c.calls.length,0)});
test('reverse refuses stale version',async()=>{const{c,f}=await run();await assert.rejects(f.reverseMainDelivery(stockId,'v2'));assert.equal(c.calls.length,0)});
