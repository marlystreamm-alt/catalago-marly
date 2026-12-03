import test from "node:test";
import assert from "node:assert/strict";
import { inventorySourcesToReview } from "../src/lib/workspace/finance.ts";

test("inventory review includes only sources without a live link", () => {
  const source = (key,date) => ({key,date,kind:"income",amount:100,title:"Prueba",category:"Venta"});
  const sources = [source("direct-sale:one","2026-01-01"),source("stock-cost:two","2026-01-02"),
    source("direct-sale:three","2026-01-03"),source("bank-mail:income:four","2026-01-04")];
  const moves = [{source_key:"direct-sale:one",voided_at:null},{source_key:"direct-sale:three",voided_at:"2026-01-04"}];
  assert.deepEqual(inventorySourcesToReview(sources,moves).map(item=>item.key),["direct-sale:three","stock-cost:two"]);
});
