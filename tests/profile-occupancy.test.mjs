import test from "node:test";
import assert from "node:assert/strict";
import { isStockClosure, profileSlot, stockExpiryQueueState } from "../src/lib/stock/profile-occupancy.ts";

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
