import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { resolveShopFeatures, effectiveCollaboratorFeatures } from "../src/lib/menus/types.ts";
import { bankTransferDetails } from "../src/lib/recharges/settings.ts";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("instruction and payment permissions are independent and disabled by default", () => {
  for (const permissions of [resolveShopFeatures({}), resolveShopFeatures({}, true)]) {
    assert.equal(permissions.instruction_methods, false);
    assert.equal(permissions.payment_methods, false);
  }
  const methodsOnly = resolveShopFeatures({ instruction_methods: true }, true);
  const delegate = effectiveCollaboratorFeatures(methodsOnly, { instruction_methods: true, payment_methods: true });
  assert.equal(delegate.instruction_methods, true);
  assert.equal(delegate.payment_methods, false);
  const both = resolveShopFeatures({ instruction_methods: true, payment_methods: true }, true);
  assert.equal(effectiveCollaboratorFeatures(both, both).payment_methods, false);
});

test("manual bank details accept only payment display fields", () => {
  const fields = bankTransferDetails.parse({
    bank: " Banco de prueba ", holder: " Titular ficticio ", account: "000000000001",
    enabled: true, email: "ficticio@example.invalid",
  });
  assert.deepEqual(fields, { bank: "Banco de prueba", holder: "Titular ficticio", account: "000000000001", note: "" });
  assert.equal(bankTransferDetails.safeParse({ ...fields, account: "12xxxx" }).success, false);
});

test("method reads and mutations qualify the channel resolved from the authorized session", async () => {
  const [fn, db] = await Promise.all([source("lib/methods/methods.functions.ts"), source("lib/methods/methods.server.ts")]);
  assert.equal((fn.match(/await s\.methodsScope\(data\)/g) ?? []).length, 3);
  assert.match(db, /requireOwnerCtx\(auth\.ownerToken\)/);
  assert.match(db, /business\.features\.instruction_methods/);
  assert.match(db, /\$\{MAIN_CHANNEL\}:\$\{business\.id\}/);
  assert.equal((db.match(/\.eq\("channel", scope\.channel\)/g) ?? []).length, 4);
  assert.match(db, /insert\(\{ \.\.\.values, channel: scope\.channel/);
});

test("automatic recharges keep their existing store boundary when manual details are enabled", async () => {
  const [customer, owner, templates] = await Promise.all([
    source("lib/customer/customer.functions.ts"), source("lib/recharges/shop-payment.functions.ts"),
    source("lib/workspace/notice-templates.functions.ts"),
  ]);
  assert.match(customer, /manualPayment: ctx\.shop\.features\?\.paymentMethods\s*\? await .*loadShopPayment\(ctx\.shop\.id\)/);
  assert.match(customer, /if \(ctx\.shop\.id\) throw new Error\("Solicita la recarga por soporte de esta tienda"\)/);
  assert.match(owner, /kind !== "dueno".*!business\.features\.payment_methods/);
  assert.match(templates, /!business\.features\.notices/);
});
