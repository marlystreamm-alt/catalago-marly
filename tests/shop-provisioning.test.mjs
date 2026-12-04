import assert from "node:assert/strict";
import test from "node:test";
import { FINANCE_OPERATION_FEATURES, COMMERCIAL_FEATURES, SHOP_ADMIN_PERMISSION_GROUPS, effectiveCollaboratorFeatures, resolveShopFeatures, shopAllowsSpace } from "../src/lib/menus/types.ts";

test("new stores default to no permissions while the legacy stock portal still works",()=>{
  assert.ok(Object.values(resolveShopFeatures({},true)).every(value=>!value));
  const legacy=resolveShopFeatures({stock_manager:true});
  assert.equal(legacy.customer_portal,true);
  assert.equal(legacy.finance,true);
  const approved=resolveShopFeatures({customer_portal:true},true);
  assert.equal(approved.customer_portal,true);
  assert.equal(approved.finance,false);
  assert.equal(approved.stock_manager,false);
});

test("standalone services keep their kind and the full store needs separate authorization",()=>{
  const features=resolveShopFeatures({directory_module:true},true);
  assert.ok(shopAllowsSpace({serviceKind:"directory",features},"directory"));
  assert.ok(!shopAllowsSpace({serviceKind:"directory",features},"catalog"));
  const store={serviceKind:"store",strictModules:true,features};
  assert.ok(shopAllowsSpace(store,"directory"));
  assert.ok(!shopAllowsSpace(store,"menu"));
});

test("a collaborator never receives privileges above the current business entitlements",()=>{
  const shop=resolveShopFeatures({edit_prices:true,finance:true,manage_team:true},true);
  const delegated=effectiveCollaboratorFeatures(shop,{edit_prices:true,finance:true,manage_team:true,stock_delete:true});
  assert.equal(delegated.edit_prices,true);
  for(const forbidden of ["finance","manage_team","stock_delete"])assert.equal(delegated[forbidden],false);
  assert.equal(effectiveCollaboratorFeatures({...shop,edit_prices:false},delegated).edit_prices,false);
});

test("commercial and legacy business links open the appropriate storefront and access scope", async () => {
  const { customerBusinessPath, ownerBusinessPath, publicBusinessPath } = await import("../src/lib/menus/links.ts");
  const store = { slug: "piloto-comercial", serviceKind: "store" };
  const catalog = { slug: "piloto-anterior", serviceKind: null };
  assert.equal(publicBusinessPath(store), "/tienda/piloto-comercial");
  assert.equal(customerBusinessPath(store), "/tienda/piloto-comercial?vista=cuenta");
  assert.equal(ownerBusinessPath(store, "propietario"), "/acceso?tienda=piloto-comercial&usuario=propietario");
  assert.equal(publicBusinessPath(catalog), "/piloto-anterior");
  assert.equal(customerBusinessPath(catalog), "/piloto-anterior");
  assert.equal(ownerBusinessPath(catalog), "/acceso?catalogo=piloto-anterior");
});

test("commercial owner sessions use separate storage and preserve the legacy session", async (context) => {
  const { clearOwnerToken, getOwnerToken, saveOwnerToken } = await import("../src/lib/menus/owner-session.ts");
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  } });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  for (const slug of [undefined, "piloto-comercial", "prueba-aislada"]) {
    clearOwnerToken(slug);
    saveOwnerToken(slug || "legacy", slug);
  }
  clearOwnerToken("piloto-comercial");
  assert.equal(getOwnerToken(), "legacy");
  assert.equal(getOwnerToken("piloto-comercial"), "");
  assert.equal(getOwnerToken("prueba-aislada"), "prueba-aislada");
  clearOwnerToken("prueba-aislada");
  clearOwnerToken();
});


test("the administrative sections offer every commercial permission exactly once", () => {
  const displayed = SHOP_ADMIN_PERMISSION_GROUPS.flatMap(group => group.keys);
  assert.deepEqual([...displayed].sort(), [...COMMERCIAL_FEATURES].sort());
});

test("finance operation permissions retain older grants and respect explicit revocations", () => {
  const previous = resolveShopFeatures({ finance: true }, true);
  const restricted = resolveShopFeatures({ finance: true, finance_moves: false, finance_void: false }, true);
  assert.ok(FINANCE_OPERATION_FEATURES.every(key => previous[key]));
  assert.equal(restricted.finance, true);
  assert.equal(restricted.finance_moves, false);
  assert.equal(restricted.finance_void, false);
  assert.equal(restricted.finance_debts, true);
  assert.ok(FINANCE_OPERATION_FEATURES.every(key => !effectiveCollaboratorFeatures(previous, previous)[key]));
});
