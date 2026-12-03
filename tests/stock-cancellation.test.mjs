import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const url=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const compile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const db=url("export const supabaseAdmin={from:()=>{const row={id:'stock-1',updated_at:'version-1',protected_delivery_id:null,status:'assigned',expires_on:'2026-12-10'};const query={select:()=>query,eq:()=>query,is:()=>query,in:()=>query,maybeSingle:async()=>({data:row,error:null}),then:(resolve,reject)=>Promise.resolve({data:globalThis.__stockDbRows||[],error:null}).then(resolve,reject)};return query;}};");
const delivery=url("export const getDeliveryRow=async()=>null;");
const operations=url("export const opsDB=()=>({rpc:async(name,args)=>{globalThis.__stockCancellationCall={name,args};return {data:'expired',error:null};}});");
const duration=url("export const businessToday=()=> '2026-11-30'; export const newStockPurchaseDates=()=>{throw Error('La prueba no crea cuentas');};export const expiresAfterMonths=()=> '2026-12-30';");
const source=compile(await readFile(new URL("../src/lib/stock/stock.server.ts",import.meta.url),"utf8"))
 .replaceAll('"@/integrations/supabase/client.server"',JSON.stringify(db))
 .replaceAll('"@/lib/deliveries/deliveries.server"',JSON.stringify(delivery))
 .replaceAll('"@/lib/workspace/operations.server"',JSON.stringify(operations))
 .replaceAll("'./duration'",JSON.stringify(duration));
const api=await import(url(source));

test("individual early cancellation sends reason to the versioned RPC",async()=>{
 globalThis.__stockCancellationCall=null;
 const result=await api.reviewStock("stock-1",null,"version-1","early_cancel",undefined,"Proveedor canceló el acceso");
 assert.deepEqual(result,{status:"expired"});
 assert.equal(globalThis.__stockCancellationCall.name,"ma2_review_stock");
 assert.equal(globalThis.__stockCancellationCall.args.p_action,"early_cancel");
 assert.equal(globalThis.__stockCancellationCall.args.p_reason,"Proveedor canceló el acceso");
 assert.equal(globalThis.__stockCancellationCall.args.p_business,null);
});

test("family early cancellation is explicit while legacy no-subscription remains unchanged",async()=>{
 globalThis.__stockCancellationCall=null;
 globalThis.__stockDbRows=[{id:"root",protected_delivery_id:null},{id:"profile",protected_delivery_id:null}];
 await api.verifyStockFamily("root",[{id:"root",version:"v1"},{id:"profile",version:"v2"}],false,undefined,"Proveedor canceló la cuenta",true);
 assert.equal(globalThis.__stockCancellationCall.args.p_action,"early_cancel_collective");
 assert.equal(globalThis.__stockCancellationCall.args.p_members[0].reason,"Proveedor canceló la cuenta");
 globalThis.__stockCancellationCall=null;
 await api.verifyStockFamily("root",[{id:"root",version:"v1"},{id:"profile",version:"v2"}],false);
 assert.equal(globalThis.__stockCancellationCall.args.p_action,"verified_invalid");
 assert.equal(globalThis.__stockCancellationCall.args.p_members[0].reason,null);
});
