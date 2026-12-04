import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { FINANCE_OPERATION_FEATURES, resolveShopFeatures } from "../src/lib/menus/types.ts";
import { COMMERCIAL_PILOT_SLUG } from "../src/lib/menus/pilot.ts";

const url = text => `data:text/javascript;base64,${Buffer.from(text).toString("base64")}`;
const server = url(`export const createServerFn = () => ({
  validator: validate => ({ handler: run => ({data}) => run({data:validate(data)}) })
});`);
const owner = url(`export const requireOwnerCtx = async () => globalThis.__pilotOwner;`);
const noLedger = url(`export const opsDB = () => ({
  from: () => { throw new Error("Test reached the ledger"); },
  rpc: () => { throw new Error("Test reached the RPC"); }
});`);
const noPayments = url(`export const loadShopPayment = async () => { throw new Error("Test read the bank configuration"); };
export const saveShopPayment = async () => { throw new Error("Test updated the bank configuration"); };`);

async function moduleAt(path, replacements) {
  let source = ts.transpileModule(await readFile(new URL("../" + path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [from, to] of Object.entries({ "@tanstack/react-start": server, zod: import.meta.resolve("zod"), ...replacements })) {
    source = source.replaceAll(JSON.stringify(from), JSON.stringify(to)).replaceAll("'" + from + "'", JSON.stringify(to));
  }
  return import(url(source));
}
const finance = await moduleAt("src/lib/workspace/shop-finance.functions.ts", {
  "./finance": new URL("../src/lib/workspace/finance.ts", import.meta.url).href,
  "@/lib/menus/menus.server": owner,
  "./operations.server": noLedger,
});
const transfer = await moduleAt("src/lib/recharges/shop-payment.functions.ts", {
  "@/lib/menus/pilot": new URL("../src/lib/menus/pilot.ts", import.meta.url).href,
  "./settings": new URL("../src/lib/recharges/settings.ts", import.meta.url).href,
  "@/lib/menus/menus.server": owner,
  "./shop-payment.server": noPayments,
});
const token = "test-business-token";
function fixture(overrides, slug = COMMERCIAL_PILOT_SLUG) {
  globalThis.__pilotOwner = { kind: "dueno", business: {
    id: crypto.randomUUID(), slug, serviceKind: "store", accessTemp: false,
    features: resolveShopFeatures(overrides, true),
  } };
}
test("a shop can consult its finance ledger without gaining write operations", async () => {
  fixture({ finance: true, stock_manager: true,
    ...Object.fromEntries(FINANCE_OPERATION_FEATURES.map(key => [key, false])),
  });
  const id = crypto.randomUUID();
  const actions = [
    { kind: "account", id, opening: 0, name: "Demo" },
    { kind: "move", id, type: "income", account: id, destination: null, amount: 100,
      category: "Demo", day: "2026-01-01", note: "", reference: "" },
    { kind: "void", id },
    { kind: "cut", id, account: id, day: "2026-01-01", counted: 0 },
    { kind: "debt", id, type: "receivable", name: "Demo", amount: 100, due: null, note: "" },
    { kind: "settle", id },
  ];
  for (const action of actions)
    await assert.rejects(finance.shopFinanceSave({ data: { token, action } }), /no tiene autorización/);
  await assert.rejects(finance.shopStockExpenseReconcile({ data: {
    token, stockId: id, account: id, expected: 100, paidOn: "2026-01-01", reference: "Demo",
  } }), /no tiene autorización/);
});

test("pilot owner cannot publish or read real bank instructions even with the saved permission", async () => {
  fixture({ payment_methods: true });
  await assert.rejects(transfer.shopPaymentLoad({ data: { token } }), /abonos de demostración/);
  await assert.rejects(transfer.shopPaymentSave({ data: { token, details: null } }), /abonos de demostración/);
  fixture({ payment_methods: true }, "otra-tienda");
  await assert.rejects(transfer.shopPaymentLoad({ data: { token } }), /Test read the bank configuration/);
});

const menusDB = url(`export const supabaseAdmin = { from(table) {
  const rows = globalThis.__pilotMenus[table];
  let found = rows;
  const query = {
    select: () => query, eq: (key,value) => { found = found.filter(row => row[key] === value); return query; },
    order: () => query, limit: () => query,
    maybeSingle: async () => ({ data: found[0] || null }),
    then: (resolve,reject) => Promise.resolve({data:found}).then(resolve,reject),
  };
  return query;
}};`);
const menus = await moduleAt("src/lib/menus/menus.server.ts", {
  "./pilot": new URL("../src/lib/menus/pilot.ts", import.meta.url).href,
  "./types": new URL("../src/lib/menus/types.ts", import.meta.url).href,
  "@/lib/appearance/theme": new URL("../src/lib/appearance/theme.ts", import.meta.url).href,
  "@/integrations/supabase/client.server": menusDB,
});

test("public catalog response suppresses pilot contact fields while retaining another store's contact", async () => {
  const makeBusiness = (id, slug) => ({
    id, slug, service_kind: "store", active: true, strict_modules: true,
    features: { catalog_module: true, show_whatsapp: true },
    whatsapp: "5555550000",
  });
  const makeSpace = (id, business_id) => ({ id, business_id, slug: id, kind: "catalog", hidden: false });
  const item = (id, business_id, space_id) => ({
    id, business_id, space_id, available: true, whatsapp: "5555550001", whatsapp_message: "Fixture",
  });
  globalThis.__pilotMenus = {
    menu_businesses: [makeBusiness("A", COMMERCIAL_PILOT_SLUG), makeBusiness("B", "otra-tienda")],
    menu_spaces: [makeSpace("piloto-catalogo", "A"), makeSpace("otro-catalogo", "B")],
    menu_categories: [],
    menu_items: [item("1", "A", "piloto-catalogo"), item("2", "B", "otro-catalogo")],
  };
  const pilot = await menus.loadPublicMenu("piloto-catalogo");
  const other = await menus.loadPublicMenu("otro-catalogo");
  assert.equal(pilot.business.features.show_whatsapp, false);
  assert.equal(pilot.business.whatsapp, "");
  assert.deepEqual(pilot.items.map(row => [row.id, row.whatsapp, row.whatsappMessage]), [["1", "", ""]]);
  assert.equal(other.business.whatsapp, "5555550000");
  assert.equal(other.items[0].whatsapp, "5555550001");
});
