import test from "node:test";
import assert from "node:assert/strict";
import { isStockClosure, profileSlot, stockExpiryQueueState, expiryAlertPlatforms, matchesExpiryFilter } from "../src/lib/stock/profile-occupancy.ts";

test("only a confirmed closure counts as a baja", () => {
  for (const value of ["No renovó","Sin suscripción", "  SIN SUSCRIPCION ", "Baja anticipada"]) {
    assert.equal(isStockClosure(value), true);
  }
  for (const value of ["Vencido", "No renovó · Validar cuenta", "Pendiente de recuperación", undefined]) {
    assert.equal(isStockClosure(value), false);
  }
});

test("an available slot requires eligibility and does not include blocked or recovering profiles", () => {
  assert.equal(profileSlot({status:"available"},true),"available");
  assert.equal(profileSlot({status:"available"},false),"blocked");
  assert.equal(profileSlot({status:"available",supportCaseId:"fixture"},true),"blocked");
  assert.equal(profileSlot({status:"available",renewalStatus:"Pendiente de recuperación"},true),"recovery");
  assert.equal(profileSlot({status:"assigned",renewalStatus:"Sin suscripción"},true),"blocked");
  assert.equal(profileSlot({status:"assigned"},false),"assigned");
});

test("closed stock stays out of expiry queues even when expired", () => {
  assert.equal(stockExpiryQueueState({status:"expired",renewalStatus:"Sin suscripción"},true),"closed");
  assert.equal(stockExpiryQueueState({status:"expired",renewalStatus:"Baja anticipada"},true),"closed");
  assert.equal(stockExpiryQueueState({status:"expired",renewalStatus:"No renovó"},true),"closed");
  assert.equal(stockExpiryQueueState({status:"review",renewalStatus:"No renovó · Validar cuenta"},true),"review");
  assert.equal(stockExpiryQueueState({status:"assigned",renewalStatus:""},true),"expired");
  assert.equal(stockExpiryQueueState({status:"assigned",renewalStatus:"Renovado"},false),"active");
});

test("alerts exclude legacy containers, closed profiles and today's valid units",()=>{
 const row=(id,extra={})=>({id,platform:id,status:"assigned",expires_on:"2026-12-24",...extra});
 assert.deepEqual(expiryAlertPlatforms([
  row("old-parent",{status:"expired"}),row("parent",{account_type:"split_parent"}),
  row("closed",{parent_stock_id:"old-parent",renewal_status:"Sin suscripción"}),
  row("today",{expires_on:"2026-12-25"}),row("pending",{status:"review"}),
  row("cancelled",{renewal_status:"Baja anticipada"}),row("overdue"),
  row("stale",{status:"available"}),row("renewed",{renewal_status:"Renovado",expires_on:"2027-01-25"})
 ],"2026-12-25"),["overdue","stale"]);
});

test("completed external orders follow the same validation rules as stock",()=>{
 for(const status of ["completed","expired","review","assigned"]){
  for(const renewalStatus of ["No renovó","Sin suscripción","Baja anticipada"])
   for(const filter of ["expired","review","all"])
    assert.equal(matchesExpiryFilter({status,renewalStatus},"expired",filter),false);
 }
 assert.equal(matchesExpiryFilter({status:"completed",renewalStatus:"Pendiente de contactar"},"expired","review"),true);
 assert.equal(matchesExpiryFilter({status:"completed",renewalStatus:"No renovó · Validar cuenta"},"unknown","review"),true);
 assert.equal(matchesExpiryFilter({status:"review"},"expired","expired"),false);
 assert.equal(matchesExpiryFilter({status:"assigned",renewalStatus:"Renovado"},"green","review"),false);
});
