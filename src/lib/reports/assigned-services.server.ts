import { businessToday } from "@/lib/stock/duration";
import { opsDB, type walletEntries } from "@/lib/workspace/operations.server";
import type { OpsRecord } from "@/lib/workspace/model";

type Service = {
  id: string;
  title: string;
  deliveredOn: string;
  expiresOn: string;
  purchaseId?: string;
};

export async function mainAssignedReportServices(
  clientId: string,
  records: OpsRecord[],
  entries: Awaited<ReturnType<typeof walletEntries>>,
): Promise<Service[]> {
  const db = opsDB();
  const today = businessToday();
  const receiptIds = records.filter(record =>
    record.module === "requests" && record.status === "completed" && record.data.clientId === clientId,
  ).map(record => record.id);
  const webIds = entries.filter(entry =>
    entry.client_id === clientId && entry.kind === "purchase" &&
    entry.note.startsWith("Pedido web por encargo · "),
  ).map(entry => entry.request_id);
  const [purchases, receipts, web] = await Promise.all([
    db.from("ma2_customer_orders").select("id,title,stock_id,expires_on,created_at").eq("client_id", clientId)
      .is("business_id", null).gte("expires_on", today).limit(250),
    receiptIds.length ? db.from("stock_items")
      .select("id,platform,account_type,related_order_id,delivered_on,expires_on")
      .is("business_id", null).in("related_order_id", receiptIds.slice(0, 250))
      .in("status", ["assigned", "expiring"]).gte("expires_on", today).not("delivered_on", "is", null) : null,
    webIds.length ? db.from("cyberdocs_orders")
      .select("notification_order_id,service_name,expires_on,created_at")
      .eq("source_key", "web_catalog").eq("status", "completed")
      .in("notification_order_id", webIds.slice(0, 250)).gte("expires_on", today) : null,
  ]);
  if (purchases.error || receipts?.error || web?.error) throw new Error("No se pudieron verificar los servicios asignados.");

  const available: Service[] = [];
  type Purchase = { id: string; title: string; stock_id: string | null; expires_on: string; created_at: string };
  const sales = (purchases.data ?? []) as Purchase[];
  const stockIds = sales.flatMap(purchase => purchase.stock_id ? [purchase.stock_id] : []);
  if (stockIds.length) {
    const assignments = await db.from("stock_items").select("id,related_order_id,delivered_on,expires_on")
      .is("business_id", null).in("id", stockIds).in("status", ["assigned", "expiring"])
      .gte("expires_on", today).not("delivered_on", "is", null);
    if (assignments.error) throw new Error("No se pudieron comprobar las asignaciones vigentes.");
    const assigned = new Map(((assignments.data ?? []) as {
      id: string; related_order_id: string; delivered_on: string; expires_on: string;
    }[]).map(row => [row.id, row]));
    for (const purchase of sales) {
      const unit = purchase.stock_id && assigned.get(purchase.stock_id);
      if (!unit || unit.related_order_id !== purchase.id) continue;
      available.push({
        id: purchase.id, title: purchase.title, deliveredOn: unit.delivered_on,
        expiresOn: purchase.expires_on < unit.expires_on ? purchase.expires_on : unit.expires_on,
        purchaseId: purchase.id,
      });
    }
  }
  for (const unit of (receipts?.data ?? []) as {
    id: string; platform: string; account_type: string; delivered_on: string; expires_on: string;
  }[]) {
    if (!stockIds.includes(unit.id)) available.push({
      id: unit.id, title: [unit.platform, unit.account_type].filter(Boolean).join(" · "),
      deliveredOn: unit.delivered_on, expiresOn: unit.expires_on,
    });
  }
  for (const order of (web?.data ?? []) as {
    notification_order_id: string; service_name: string; created_at: string; expires_on: string;
  }[]) {
    available.push({
      id: order.notification_order_id, title: order.service_name,
      deliveredOn: order.created_at, expiresOn: order.expires_on,
    });
  }
  const comboUnits = records.some(record => record.data.comboStockIds)
    ? await (await import("@/lib/customer/combo-access.server")).assignedComboUnits(clientId, records) : [];
  const known = new Set([...available.map(service => service.id), ...stockIds]);
  for (const { row } of comboUnits) {
    if (known.has(row.id)) continue;
    known.add(row.id);
    available.push({ id: row.id, title: [row.platform, row.account_type].filter(Boolean).join(" · "),
      deliveredOn: row.delivered_on, expiresOn: row.expires_on });
  }
  return available.sort((a, b) => b.deliveredOn.localeCompare(a.deliveredOn));
}
