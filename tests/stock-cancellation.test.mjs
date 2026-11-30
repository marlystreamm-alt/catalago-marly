import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const url = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const compile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const db = url("export const supabaseAdmin={from:()=>{const row={id:'stock-1',updated_at:'version-1',protected_delivery_id:null,status:'assigned',expires_on:'2026-12-10'};const query={select:()=>query,eq:()=>query,is:()=>query,maybeSingle:async()=>({data:row,error:null})};return query;}};");
const delivery = url("export const getDeliveryRow=async()=>null;");
const operations = url("export const opsDB=()=>({rpc:async(name,args)=>{globalThis.__stockCancellationCall={name,args};return {data:'expired',error:null};}});");
const duration = url("export const businessToday=()=> '2026-11-30'; export const expiresAfterMonths=()=> '2026-12-30';");
const source = compile(await readFile(new URL("../src/lib/stock/stock.server.ts", import.meta.url), "utf8"))
  .replaceAll('"@/integrations/supabase/client.server"', JSON.stringify(db))
  .replaceAll('"@/lib/deliveries/deliveries.server"', JSON.stringify(delivery))
  .replaceAll('"@/lib/workspace/operations.server"', JSON.stringify(operations))
  .replaceAll("'./duration'", JSON.stringify(duration));
const api = await import(url(source));
test("individual early cancellation sends reason to the versioned RPC", async () => {
  globalThis.__stockCancellationCall = null;
  const result = await api.reviewStock("stock-1", null, "version-1", "verified_invalid", undefined, "Proveedor canceló el acceso");
  assert.deepEqual(result, { status: "expired" });
  assert.equal(globalThis.__stockCancellationCall.name, "ma2_review_stock");
  assert.equal(globalThis.__stockCancellationCall.args.p_action, "verified_invalid");
  assert.equal(globalThis.__stockCancellationCall.args.p_reason, "Proveedor canceló el acceso");
  assert.equal(globalThis.__stockCancellationCall.args.p_business, null);
});
test("business-owned early cancellation preserves the business scope", async () => {
  globalThis.__stockCancellationCall = null;
  await api.reviewStock("stock-1", "business-1", "version-1", "verified_invalid", undefined, "Cliente solicitó baja");
  assert.equal(globalThis.__stockCancellationCall.args.p_business, "business-1");
  assert.equal(globalThis.__stockCancellationCall.args.p_reason, "Cliente solicitó baja");
});
