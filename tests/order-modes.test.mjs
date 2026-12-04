import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { catalogCombo, groupedMainOrder } from "../src/lib/catalog/combo-orders.ts";
import { isOnRequestOrder } from "../src/lib/catalog/on-request.ts";

const ordinary = { catalogId: "marly", items: [{ name: "Cuenta", price: 90 }], message: "" };

test("serves structured and existing on-request orders without changing inventory mode", () => {
  assert.equal(isOnRequestOrder(ordinary), false);
  assert.equal(isOnRequestOrder({ ...ordinary, items: [{ ...ordinary.items[0], orderMode: "on_request" }] }), true);
  assert.equal(isOnRequestOrder({ ...ordinary, catalogId: "store-ma2", items: [] }), true);
  assert.equal(isOnRequestOrder({ ...ordinary, message: "Cliente: Prueba\nModalidad: Por encargo\nEntrega: Después" }), true);
  assert.equal(isOnRequestOrder({ ...ordinary, message: "Cliente preguntó por encargo" }), false);
});

test("the public request keeps its mode and admin preparation bypasses automatic stock for an encargo", async () => {
  const route = await readFile(new URL("../src/routes/api/public/orders.ts", import.meta.url), "utf8");
  const intent = await readFile(new URL("../src/components/catalog/on-request-dialog.tsx", import.meta.url), "utf8");
  const preparation = await readFile(new URL("../src/lib/customer/order-management.functions.ts", import.meta.url), "utf8");
  assert.match(intent, /orderMode:"on_request"/);
  assert.match(route, /orderMode: z.enum\(\["on_request", "combo"\]\).optional\(\)/);
  assert.ok(preparation.indexOf("if (onRequest) return") > 0);
  assert.ok(preparation.indexOf("if (onRequest) return") < preparation.indexOf(".listStock(null)"));
});

test("MA² groups new and older combo orders without changing individual requests", () => {
  const order = { catalogId: "clientes", serviceName: "Promoción", items: [{ name: "Disney", price: 90 }] };
  assert.equal(groupedMainOrder(order), false);
  assert.equal(groupedMainOrder({ ...order, items: [{ ...order.items[0], orderMode: "combo" }] }), true);
  assert.equal(groupedMainOrder({ ...order, items: [{ name: "1 x Disney", price: 90 }, { name: "1 x ViX", price: 20 }] }), true);
  assert.equal(groupedMainOrder({ ...order, serviceName: "Combo MAGIA" }), true);
  assert.equal(groupedMainOrder({ ...order, catalogId: "tienda-contratada", serviceName: "Combo MAGIA" }), false);
  assert.equal(catalogCombo("clientes", undefined, "Quintetos navideños"), true);
});
