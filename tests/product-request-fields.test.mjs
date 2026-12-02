import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
const { productRequirementsSchema } = await vite.ssrLoadModule("/src/lib/customer/product-requirements.ts");
const { validateConfiguredRequest } = await vite.ssrLoadModule("/src/lib/customer/product-request.server.ts");
const email = { id: crypto.randomUUID(), type: "email", label: "Correo de activación", required: true };
const pdf = { id: crypto.randomUUID(), type: "pdf", label: "Comprobante PDF", required: false };

test("config rejects repeated standard fields and labels", () => {
  assert.equal(productRequirementsSchema.safeParse({ eta: "", fields: [email, { ...email, id: crypto.randomUUID(), label: "Correo alternativo" }] }).success, false);
  assert.equal(productRequirementsSchema.safeParse({ eta: "", fields: [email, { ...pdf, label: email.label.toUpperCase() }] }).success, false);
});

test("checkout enforces configured fields and omits arbitrary fields", () => {
  const config = { eta: "", fields: [email, pdf] };
  assert.throws(() => validateConfiguredRequest(config, {}), /Completa el campo/);
  assert.throws(() => validateConfiguredRequest(config, { [email.id]: "correo inválido" }), /Revisa el campo/);
  assert.deepEqual(validateConfiguredRequest(config, { [email.id]: "fixture@example.test", [crypto.randomUUID()]: "dato sobrante" }), {
    details: "Correo de activación: fixture@example.test", attachments: [],
  });
});

test("checkout accepts PDF signatures and rejects mismatched files", () => {
  const config = { eta: "", fields: [pdf] };
  const fixture = { name: "prueba.pdf", type: "application/pdf", dataUrl: "data:application/pdf;base64," + Buffer.from("%PDF-1.7\n").toString("base64") };
  assert.deepEqual(validateConfiguredRequest(config, { [pdf.id]: fixture }).attachments, [fixture]);
  assert.throws(() => validateConfiguredRequest(config, { [pdf.id]: { ...fixture, dataUrl: "data:application/pdf;base64," + Buffer.from("not a pdf").toString("base64") } }), /formato válido/);
});

test.after(() => vite.close());
