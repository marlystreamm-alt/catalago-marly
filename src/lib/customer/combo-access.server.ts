import { comboServices } from "@/lib/stock/combo-delivery";
import { businessToday } from "@/lib/stock/duration";
import { rowToStock } from "@/lib/stock/stock.server";
import { opsDB } from "@/lib/workspace/operations.server";
import type { OpsRecord } from "@/lib/workspace/model";

export async function assignedComboUnits(clientId: string, records: OpsRecord[], onlyId?: string) {
  const combos = records.filter(record => record.module === "requests" && record.status === "completed" &&
    record.data.clientId === clientId && record.data.comboStockIds);
  if (!combos.length) return [];
  const grouped = combos.flatMap(record => comboServices(record).map(service => ({ record, service })));
  const ids = [...new Set(grouped.map(link => link.service.id))].filter(id => !onlyId || id === onlyId);
  const units = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const found = await opsDB().from("stock_items")
      .select(onlyId ? "*" : "id,platform,account_type,delivered_on,expires_on,related_order_id")
      .is("business_id", null).in("id", ids.slice(offset, offset + 100))
      .in("status", ["assigned", "expiring"]).not("delivered_on", "is", null)
      .gte("expires_on", businessToday());
    if (found.error) throw new Error("No se pudieron comprobar las entregas.");
    for (const row of found.data ?? []) {
      const link = grouped.find(({ record, service }) => service.id === row.id &&
        (record.id === row.related_order_id || (service.originalDelivered &&
          service.originalDelivered === row.delivered_on && service.originalOrder === (row.related_order_id || ""))));
      if (link) units.push({ row, gift: link.service.gift, combo: link.record.title });
    }
  }
  return units;
}

export async function readComboUnit(clientId: string, records: OpsRecord[], id: string) {
  const access = (await assignedComboUnits(clientId, records, id))[0];
  if (!access) throw new Error("El servicio ya no está asignado o vigente.");
  const unit = await rowToStock(access.row);
  let credentials = unit;
  if (unit.parentStockId) {
    const parent = await opsDB().from("stock_items").select("*").eq("id", unit.parentStockId).is("business_id", null).maybeSingle();
    if (parent.error || !parent.data) throw new Error("Acceso no disponible.");
    credentials = await rowToStock(parent.data);
  }
  return {
    id: unit.id, title: unit.platform + " · " + unit.accountType, username: credentials.username,
    password: credentials.password, profilePin: unit.profilePin, deliveredOn: unit.deliveredOn, expiresOn: unit.expiresOn,
    link: "", notes: unit.profileName ? "Perfil: " + unit.profileName : "",
    guides: [] as { title: string; image: string }[],
  };
}
