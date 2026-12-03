import test from "node:test";
import assert from "node:assert/strict";
import { isStockFreeOrder } from "../src/lib/customer/order-flow.ts";

test("an on-request storefront order cannot be treated as a stock order", () => {
  assert.equal(isStockFreeOrder({ sourceKey: "web_catalog", sourceLabel: "Por encargo" }), true);
  assert.equal(isStockFreeOrder({ sourceKey: "web_catalog", sourceLabel: "Página web",
    rawMessage: "Modalidad: Por encargo\nServicio: Acta de nacimiento" }), true);
  assert.equal(isStockFreeOrder({ sourceKey: "web_catalog", sourceLabel: "Página web",
    rawMessage: "Cliente: preguntó por encargo" }), false);
  assert.equal(isStockFreeOrder({ sourceKey: "cyberdocsmx_bot", sourceLabel: "Cyberdoc",
    rawMessage: "Modalidad: Por encargo" }), false);
});
