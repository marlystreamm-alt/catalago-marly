import assert from "node:assert/strict";
import test from "node:test";
import { effectiveCollaboratorFeatures, resolveShopFeatures, shopAllowsSpace } from "../src/lib/menus/types.ts";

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
