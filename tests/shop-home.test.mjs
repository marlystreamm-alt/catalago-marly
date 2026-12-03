import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const asModule = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
async function readModule(file, imports) {
  let code = ts.transpileModule(await readFile(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  for (const [specifier, url] of Object.entries(imports)) {
    code = code.replaceAll(JSON.stringify(specifier), JSON.stringify(url))
      .replaceAll(`'${specifier}'`, JSON.stringify(url));
  }
  return asModule(code);
}

test("Inicio consulta inventario e historial de la tienda y omite importes sin permiso", async () => {
  const server = await readModule("../src/lib/stock/dashboard.server.ts", {
    "@/lib/workspace/operations.server": asModule(`export const opsDB=()=>globalThis.homeDb();
      export const readRecords=async()=>[
        {data:{shopId:"a"},status:"in_progress"}, {data:{shopId:"b"},status:"pending"},
        {data:{shopId:"a"},status:"completed"}, {data:{shopId:"main"},status:"pending"},
      ];`),
    "./dashboard-summary": new URL("../src/lib/stock/dashboard-summary.ts", import.meta.url).href,
    "./duration": asModule('export const businessToday=()=>"2026-12-03";'),
  });
  const { loadStockDashboard, countShopCases } = await import(server);
  const calls = [];
  globalThis.homeDb = () => ({ from(table) {
    const row = { table };
    const query = {
      select(fields) { row.fields = fields; return this; },
      order() { return this; },
      range() { return this; },
      eq(field, value) { Object.assign(row, { field, value }); return this; },
      is(field, value) { return this.eq(field, value); },
      async maybeSingle() { calls.push(row); return { data: { minimum_per_platform: 3 } }; },
      then(resolve) { calls.push(row); return Promise.resolve(resolve({ data: [] })); },
    };
    return query;
  } });
  try {
    assert.equal((await loadStockDashboard("a", false)).minimumPerPlatform, 3);
    assert.deepEqual(calls.map(r => r.value), ["a", "a", "a"]);
    assert.equal(calls.filter(r => r.field === "business_id").length, 2);
    assert.ok(calls.every(r => !/cost|sale_price/.test(r.fields)));
    calls.length = 0;
    await loadStockDashboard(null);
    assert.equal(calls.filter(r => r.field === "business_id" && r.value === null).length, 2);
    assert.equal(calls.filter(r => r.fields.includes("sale_price")).length, 2);
    assert.equal(await countShopCases("a", "requests"), 1);
  } finally { delete globalThis.homeDb; }
});

test("Inicio obtiene permisos y negocio de la sesión sin aceptar ámbitos del navegador", async () => {
  const functions = await readModule("../src/lib/stock/dashboard.functions.ts", {
    "@tanstack/react-start": asModule("export const createServerFn=()=>({validator:v=>({handler:h=>({data})=>h({data:v(data)})})});"),
    "zod": import.meta.resolve("zod"),
    "@/lib/menus/menus.server": asModule(`export async function requireOwnerCtx(token) {
      if (!token.startsWith("demo-owner-")) throw Error("Inicia sesión");
      const id = token.slice(11);
      return { kind: id==="a" ? "dueno" : "equipo", business: {id,slug:id,serviceKind:"store",
        features:{ stock_manager: id!=="c", finance: true, customer_portal: true,
          customer_requests: id==="a", customer_support: id!=="c" }} };
    }`),
    "./dashboard.server": asModule(`export const loadStockDashboard=async(id, canReadAmounts)=>({id,canReadAmounts});
      export const countShopCases=async(id, module)=>id==="a"&&module==="requests"?1:0;`),
  });
  const { ownerDashboard } = await import(functions);
  const load = token => ownerDashboard({ data: { token, businessId: "otra tienda" } });
  assert.deepEqual(await load("demo-owner-a"), {
    stock: { id: "a", canReadAmounts: true }, pending: 1, reports: 0, canReadAmounts: true,
  });
  assert.deepEqual(await load("demo-owner-b"), {
    stock: { id: "b", canReadAmounts: false }, pending: null, reports: 0, canReadAmounts: false,
  });
  assert.deepEqual(await load("demo-owner-c"), { stock: null, pending: null, reports: null, canReadAmounts: false });
  await assert.rejects(load("sin-sesion-demo"), /Inicia sesión/);
});
