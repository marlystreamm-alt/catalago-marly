import test from "node:test";
import assert from "node:assert/strict";
import { deliveryPlatformLabel } from "../src/lib/stock/master-products.ts";

test("delivery labels use the actual stock type without repeating a legacy suffix", () => {
  for (const name of ["Netflix Completa", "Netflix · Cuenta completa", "Netflix - Perfil individual", "Netflix Perfiles"]) {
    assert.equal(deliveryPlatformLabel(name), "Netflix");
  }
  assert.equal(deliveryPlatformLabel("Disney+ Estándar"), "Disney+ Estándar");
  assert.equal(deliveryPlatformLabel("Netflix Privado"), "Netflix Privado");
  assert.equal(deliveryPlatformLabel("Servicio Completa Plus"), "Servicio Completa Plus");
});
