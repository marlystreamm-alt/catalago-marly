import test from "node:test";
import assert from "node:assert/strict";
import {compareDeliveries,deliveryDateKey} from "../src/lib/stock/delivery-sort.ts";
import {readFile} from "node:fs/promises";

test("deliveries use Monterrey dates, newest first by default, with unknown dates last",()=>{
  const records=[
    ["manual",deliveryDateKey("2026-11-27T20:20:15Z")],
    ["combo",deliveryDateKey("2026-11-27T10:20:26Z")],
    ["stock",deliveryDateKey("2026-11-25")],
    ["unknown",deliveryDateKey(null)],
  ].map(([id,date])=>({id,date}));
  assert.deepEqual(records.slice().sort(compareDeliveries).map(r=>r.id),["manual","combo","stock","unknown"]);
  assert.deepEqual(records.slice().sort((a,b)=>compareDeliveries(a,b,"oldest")).map(r=>r.id),["stock","combo","manual","unknown"]);
  assert.equal(deliveryDateKey("2026-11-27","2026-11-28T01:00:00Z"),"2026-11-27 19:00:00");
  assert.equal(deliveryDateKey("2026-11-27","2026-11-29T01:00:00Z"),"2026-11-27 00:00:00");
});

test("inventory combines manual entries and stock without a separate history and exposes combos",async()=>{
  const [workspace,insights]=await Promise.all(["seller-workspace.tsx","insights-panels.tsx"].map(name=>readFile(new URL(`../src/components/workspace/${name}`,import.meta.url),"utf8")));
  assert.doesNotMatch(workspace,/Historial de servicios manuales|Productos, precios y combos/);
  assert.match(workspace,/\['stock','Stock'\],\['deliveries','Entregas y vigencias'\]/);
  assert.match(workspace,/grid grid-cols-2 gap-1\.5/);
  assert.match(workspace,/onClick=\{\(\)=>changeInventoryView\("combos"\)\}/);
  assert.match(workspace,/inventoryView==="combos"\?<\>[\s\S]*?aria-label="Modalidad"[\s\S]*?>Individual<\/Button>[\s\S]*?>Lotes<\/Button>[\s\S]*?>Combos<\/Button>[\s\S]*?<StockComboPlanner/);
  assert.match(insights,/!representedManual.has\(record.id\)/);
  assert.match(insights,/compareDeliveries\(a, b, deliveryOrder\)/);
  assert.match(insights,/setDeliveryOrder\] = useState<"oldest" \| "newest">\(newestDeliveryFirst\)/);
  assert.match(insights,/countdownText\(r\.expiresOn\)/);
  assert.equal((insights.match(/countdownText\(r\.expiresOn\)/g)||[]).length,1);
  assert.match(insights,/phoneMatches\.length===1/);
  assert.match(insights,/!r\.parentStockId \? root\?\.clientWhatsapp : ""/);
  assert.match(insights,/resellerComplete=client\?\.priceTier==="reseller"/);
  assert.doesNotMatch(insights,/Datos de entrega, acceso y perfiles/);
});
