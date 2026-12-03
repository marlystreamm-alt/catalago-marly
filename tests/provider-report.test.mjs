import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProviderReport,
  providerWarrantyEnd,
  providerCreditCents,
  providerReportTemplate,
  sameProvider,
} from "../src/lib/support/provider-report.ts";

test("provider aliases are explicit and the shared report keeps P./C. and the failure fields", () => {
  assert.ok(sameProvider("🌸 Yassmine", "Yasmin"));
  assert.ok(sameProvider("🟢 Monky 2.0", "Monky"));
  assert.ok(sameProvider("Román", "Roman"));
  assert.ok(!sameProvider("Roman x Monky", "Román"));
  const template = providerReportTemplate("Román");
  assert.equal(template, providerReportTemplate("Monky"));
  assert.notEqual(template, providerReportTemplate("Yasmin"));
  const fields = {
    plataforma: "Max Platino",
    tipo_corto: "C.",
    falla: "Sin suscripción",
    correo: "demo@example.test",
    contraseña: "ficticia",
  };
  assert.match(
    buildProviderReport(template, fields, false),
    /^Max Platino C\. \/ Falla: Sin suscripción/,
  );
  assert.doesNotMatch(buildProviderReport(template, fields, false), /ficticia|🗝️/);
  assert.match(buildProviderReport(template, fields, true), /🗝️: ficticia/);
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
