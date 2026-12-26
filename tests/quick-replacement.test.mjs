import assert from "node:assert/strict";
import test from "node:test";
import { remainingService, replacementChoice, replacementLabel, replacementText } from "../src/lib/support/replacement.ts";
import { credentialsWhatsAppUrl } from "../src/lib/stock/delivery-panel.ts";

test("the first server-approved replacement is suggested without changing the list", () => {
  const rows = Object.freeze([{ id: "b", version: "first" }, { id: "a", version: "second" }]);
  assert.equal(replacementChoice(rows, ""), rows[0]);
  assert.equal(replacementChoice(rows, "a"), rows[1]);
  assert.equal(replacementChoice(rows, "unavailable"), undefined);
  assert.equal(replacementChoice([], ""), undefined);
  assert.equal(replacementChoice(null, ""), undefined);
  assert.equal(replacementLabel("Plan · Cubre hasta 2027-01-02 · 123abc"), "Plan · Cubre hasta el 02/01/2027 · 123abc");
});

test("replacement uses the remaining service across month boundaries and expires on the original date", () => {
  assert.equal(remainingService("2027-01-03", "2026-12-30"), "Quedan 4 días");
  assert.equal(remainingService("2027-01-01", "2026-12-31"), "Queda 1 día");
  assert.equal(remainingService("2026-12-30", "2026-12-30"), "Vence hoy");
  assert.match(remainingService("2026-12-29", "2026-12-30"), /venció/);
  assert.match(remainingService(null, "2026-12-30"), /Sin fecha/);
});

test("replacement draft retains the original date and access text and requires an explicit recipient", () => {
  const message = replacementText("Servicio · Perfil 3\nhttps://example.test/e/demo?t=a%26b", "2027-01-05");
  assert.match(message, /05\/01\/2027/);
  assert.match(message, /sin costo adicional/);
  assert.equal(credentialsWhatsAppUrl("", message), "");
  const draft = new URL(credentialsWhatsAppUrl("81 0000 0000", message));
  assert.equal(draft.pathname, "/528100000000");
  assert.equal(draft.searchParams.get("text"), message);
  assert.ok(!replacementText("Servicio", null).includes("vigencia"));
});
