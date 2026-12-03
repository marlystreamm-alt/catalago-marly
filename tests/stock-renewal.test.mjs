import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const db=url(`export const supabaseAdmin={from:(table)=>globalThis.__renewalDB.from(table)};`);
const ops=url(`export const opsDB=()=>({rpc:(name,args)=>globalThis.__renewalRPC(name,args)});`);
const duration=url(`export const businessToday=()=>"2026-11-25";export const newStockPurchaseDates=()=>{throw Error("La prueba no crea cuentas");};export const expiresAfterMonths=()=>"2026-12-25";`);
const source=compile(await readFile(new URL('../src/lib/stock/stock.server.ts',import.meta.url),'utf8')).replaceAll('"@/integrations/supabase/client.server"',JSON.stringify(db)).replaceAll("'./duration'",JSON.stringify(duration)).replaceAll('"@/lib/workspace/operations.server"',JSON.stringify(ops));
const api=await import(url(source));
function fixture(extra={}){
 const row={id:'stock-1',status:'assigned',business_id:null,client_name:'Fixture',delivered_on:'2026-10-25',expires_on:'2026-11-25',updated_at:'version-1',password_cipher:'unchanged',sale_price:55,...extra},writes=[],history=[];
 globalThis.__renewalDB={from:table=>{let patch=null;const filters=[];const q={select:()=>q,eq:(k,v)=>{filters.push([k,v]);return q},is:(k,v)=>{filters.push([k,v]);return q},in:(k,v)=>{filters.push([k,v]);return q},update:p=>{patch=p;return q},insert:async p=>{assert.equal(table,'stock_history');history.push(p);return {error:null}},maybeSingle:async()=>{if(!filters.every(([k,v])=>v instanceof Array?v.includes(row[k]):row[k]===v))return {data:null,error:null};if(patch){writes.push(patch);Object.assign(row,patch);}return {data:{...row},error:null}}};return q;}};
 return {row,writes,history};
}
test('both panels use the same renewal transaction with the corresponding scope',async()=>{
 const calls=[];
 globalThis.__renewalRPC=async(name,args)=>{calls.push([name,args]);return {error:null};};
 await api.updateMainRenewal('stock-1','version-1','2026-12-25');
 await api.confirmStockRenewal('stock-2','business-1','version-2','2026-12-28');
 assert.deepEqual(calls,[
  ['ma2_confirm_stock_renewal',{p_id:'stock-1',p_business:null,p_version:'version-1',p_expiry:'2026-12-25'}],
  ['ma2_confirm_stock_renewal',{p_id:'stock-2',p_business:'business-1',p_version:'version-2',p_expiry:'2026-12-28'}],
 ]);
});
test('errors from the renewal transaction are surfaced to the operator',async()=>{
 globalThis.__renewalRPC=async()=>({error:{message:'La cuenta cambió'}});
 await assert.rejects(api.updateMainRenewal('stock-1','stale','2026-12-25'),/La cuenta cambió/);
});
test('marking an alert as sent does not renew or charge an account',async()=>{
 const s=fixture();await api.updateMainRenewal('stock-1','version-1');assert.equal(s.row.expires_on,'2026-11-25');assert.ok(s.row.renewal_notified_at);assert.deepEqual(Object.keys(s.writes[0]).sort(),['renewal_notified_at','updated_at']);
});
