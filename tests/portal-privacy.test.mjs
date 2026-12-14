import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const url = text => "data:text/javascript;base64," + Buffer.from(text).toString("base64");
async function compile(path, imports = {}) {
  let code = ts.transpileModule(await readFile(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  for (const [name, target] of Object.entries(imports)) code = code.replaceAll(JSON.stringify(name), JSON.stringify(target));
  return url(code);
}
const appearance = await compile("../src/lib/appearance/theme.ts");
const types = await compile("../src/lib/catalog/types.ts");
const projection = await compile("../src/lib/catalog/public-state.ts", {
  "@/lib/appearance/theme": appearance, "./types": types,
});
const api = await import(await compile("../src/lib/catalog/sync.functions.ts", {
  "@tanstack/react-start": url("export const createServerFn=()=>({validator:v=>({handler:h=>({data})=>h({data:v(data)})})});"),
  "@tanstack/react-start/server": url("export const setResponseHeader=(name,value)=>{globalThis.privacyFixture.cache=[name,value]};"),
  "@/integrations/supabase/client.server": url(`
    const fixture = () => globalThis.privacyFixture;
    export const supabaseAdmin = {
      from: table => {
        fixture().reads.push(table);
        return {select: () => ({eq: () => ({
          maybeSingle: async () => ({data: {state: fixture().state}}),
          single: async () => ({data: {admin_must_change: fixture().mustChange}}),
        })})};
      },
      rpc: (name, args) => {
        fixture().reads.push([name, args.p_tier]);
        const id = args.p_tier === "reseller" ? "revendedores" : "clientes";
        return {maybeSingle: async () => ({data: {state: {
          version: 2, catalogs: {[id]: fixture().state.catalogs[id]},
        }}})};
      },
    };`),
  "@/lib/sessions.server": url(`
    export class InvalidAdminSessionError extends Error {}
    export const requireServerSession = async token => {
      globalThis.privacyFixture.reads.push("session");
      if (token !== globalThis.privacyFixture.admin) throw new InvalidAdminSessionError("Denied");
      return {};
    };`),
  "@/lib/customer/customer.server": url(`
    export const hasCustomerSessionCookie = () => true;
    export const customerCatalogTier = async () => globalThis.privacyFixture.tier;`),
  "./public-state": projection,
  "./storage": url("export const normalizeState=s=>s;"),
  zod: import.meta.resolve("zod"),
}));

test("catalog API returns one price tier per customer session and full state only to admin", async () => {
  const catalog = (id, price) => ({
    id, name: id, categories: [], spaceType: "catalog",
    services: [
      { id: "product", active: true, name: "Streaming", price, cost: 7,
        customFields: [{ label: "Proveedor", value: "fixture-confidencial" }] },
      { id: "hidden-product", name: "Inactive", active: false, price: 1 },
    ],
    log: [{ before: "fixture-confidencial" }], secret: "fixture-confidencial",
  });
  globalThis.privacyFixture = {
    tier: "retail", admin: crypto.randomUUID(), reads: [], mustChange: false,
    state: { version: 2, catalogs: {
      clientes: catalog("clientes", 80), revendedores: catalog("revendedores", 40), cyberdoc: catalog("cyberdoc", 11),
    } },
  };
  const retail = await api.catalogSyncLoad({ data: { tier: "reseller" } });
  assert.deepEqual(Object.keys(retail.state.catalogs), ["clientes"]);
  assert.equal(retail.state.catalogs.clientes.services[0].price, 80);
  assert.deepEqual(globalThis.privacyFixture.reads, [["ma2_public_catalog", "retail"]]);
  assert.equal(retail.state.catalogs.clientes.services.length, 1);
  assert.doesNotMatch(JSON.stringify(retail), /confidencial|cost|customFields|cyberdoc|revendedores/);
  globalThis.privacyFixture.tier = "reseller";
  const reseller = await api.catalogSyncLoad({ data: {} });
  assert.deepEqual(Object.keys(reseller.state.catalogs), ["revendedores"]);
  assert.equal(reseller.state.catalogs.revendedores.services[0].price, 40);
  await assert.rejects(api.catalogSyncLoad({ data: { token: crypto.randomUUID() } }), /Denied/);
  const adminToken = globalThis.privacyFixture.admin;
  globalThis.privacyFixture.reads = [];
  const admin = await api.catalogSyncLoad({ data: { token: adminToken, restoreSession: true } });
  assert.deepEqual(admin.admin, { mustChangePassword: false });
  assert.deepEqual(globalThis.privacyFixture.reads, ["session", "notification_settings", "catalog_app_state"]);
  assert.equal(admin.state.catalogs.cyberdoc.services[0].price, 11);
  assert.deepEqual(globalThis.privacyFixture.cache, ["Cache-Control", "private, no-store"]);
  globalThis.privacyFixture.reads = [];
  globalThis.privacyFixture.mustChange = true;
  const restricted = await api.catalogSyncLoad({ data: { token: adminToken, restoreSession: true } });
  assert.deepEqual(restricted.admin, { mustChangePassword: true });
  assert.deepEqual(globalThis.privacyFixture.reads, ["session", "notification_settings", ["ma2_public_catalog", "reseller"]]);
  const expired = await api.catalogSyncLoad({ data: { token: crypto.randomUUID(), restoreSession: true } });
  assert.equal(expired.admin, undefined);
  assert.deepEqual(Object.keys(expired.state.catalogs), ["revendedores"]);
});
