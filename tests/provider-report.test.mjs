import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProviderReport,
  providerWarrantyEnd,
  providerCreditCents,
  providerReportTemplate,
  sameProvider,
} from "../src/lib/support/provider-report.ts";

test("provider aliases keep the requested formats and authorized passwords", () => {
  assert.ok(sameProvider("🌸 Yassmine", "Yasmin"));
  assert.ok(sameProvider("🟢 Monky 2.0", "Monky"));
  assert.ok(sameProvider("Román", "Roman"));
  assert.ok(!sameProvider("Roman x Monky", "Román"));
  const fields = {
    plataforma: "Max Platino", tipo_corto: "C", falla: "Sin suscripción",
    correo: "demo@example.test", contraseña: "ficticia", compra: "04/12/2026",
    fecha_falla: "05/12/2026", entrega: "04/12/2026",
  };
  for (const provider of ["Monky", "Román"]) {
    assert.equal(buildProviderReport(providerReportTemplate(provider), fields, true),
      "Plataforma: Max Platino\nCorreo: demo@example.test\nFecha de compra: 04/12/2026\nFecha de falla: 05/12/2026\nProblema: Sin suscripción");
  }
  const yasmin = providerReportTemplate("Yassmine");
  assert.equal(buildProviderReport(yasmin, fields, false),
    "Plataforma: Max Platino (C) // Falla: Sin suscripción\n✉️: demo@example.test\nFecha de entrega: 04/12/2026");
  assert.match(buildProviderReport(yasmin, fields, true), /🗝️: ficticia/);
});

test("legacy supplier balances are retained in exact cents without implicit coercion", () => {
  assert.equal(providerCreditCents(undefined), 0);
  assert.equal(providerCreditCents("27.11"), 2711);
  assert.throws(() => providerCreditCents("10,99"));
  assert.throws(() => providerCreditCents("-10"));
});

test("warranty dates come from the recorded reference date and configured days", () => {
  assert.equal(providerWarrantyEnd("2026-12-10", "25"), "2027-01-04");
  assert.equal(providerWarrantyEnd(null, "25"), "");
  assert.equal(providerWarrantyEnd("2026-12-10", undefined), "");
});
