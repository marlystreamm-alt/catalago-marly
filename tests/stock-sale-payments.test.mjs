import test from "node:test";
import assert from "node:assert/strict";
import { stockSalePaymentBalance } from "../src/lib/workspace/finance.ts";

const sale = { id: "folio", amount: 10000, day: "2026-12-01", credit: true };
const move = (id, fields = {}) => ({
  id, kind: "income", amount_cents: 2500, occurred_on: "2026-12-02",
  voided_at: null, source_key: null, reference: "Folio de pago", ...fields,
});

test("only active payments linked to the sale reduce the remaining credit", () => {
  const active = move("active", { sale_payment_for: "folio" });
  const voided = move("void", { sale_payment_for: "folio", voided_at: "2026-12-03" });
  const other = move("other", { sale_payment_for: "otro" });
  const standalone = move("standalone");
  assert.deepEqual(stockSalePaymentBalance(sale, [active, voided, other, standalone]), {
    payments: [active, voided], paid: 2500, remaining: 7500, available: [standalone],
  });
});

test("paid, unrelated or unsupported movements cannot be chosen as new proof", () => {
  const candidates = [
    move("no-reference", { reference: " " }),
    move("before-sale", { occurred_on: "2026-11-30" }),
    move("wallet-credit", { source_key: "recharge:123" }),
    move("expense", { kind: "expense" }),
    move("too-large", { amount_cents: 10001 }),
  ];
  assert.deepEqual(stockSalePaymentBalance(sale, candidates).available, []);
});
