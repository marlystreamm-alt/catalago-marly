import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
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
  assert.match(route, /orderMode: z.literal\("on_request"\).optional\(\)/);
  assert.ok(preparation.indexOf("if (onRequest) return") > 0);
  assert.ok(preparation.indexOf("if (onRequest) return") < preparation.indexOf(".listStock(null)"));
});
