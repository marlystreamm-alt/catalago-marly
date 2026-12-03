import { opsDB, readRecords } from "@/lib/workspace/operations.server";
import { businessToday } from "./duration";
import { DEFAULT_STOCK_MINIMUM, stockDashboardSummary, type DashboardStock } from "./dashboard-summary";

export async function loadStockDashboard(businessId: string | null, canReadAmounts = true) {
  const db = opsDB();
  const fields = "id,platform,parent_stock_id,expires_on,delivered_on";
  const amounts = canReadAmounts ? ",cost,sale_price" : "";
  const load = async (table: "stock_items" | "ma2_released_stock_sales", columns: string) => {
    const rows: DashboardStock[] = [];
    for (let from = 0; ; from += 1000) {
      const query = db.from(table).select(columns).order("id").range(from, from + 999);
      const { data, error } = await (businessId ? query.eq("business_id", businessId) : query.is("business_id", null));
      if (error) throw new Error("No se pudo cargar el resumen de inventario.");
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) return rows;
    }
  };
  const [current, released, settings] = await Promise.all([
    load("stock_items", fields + ",status,renewal_status" + amounts),
    load("ma2_released_stock_sales", fields + amounts),
    db.from("stock_alert_settings").select("minimum_per_platform").eq("business_key", businessId ?? "main").maybeSingle(),
  ]);
  if (settings.error) throw new Error("No se pudo cargar la configuración de alertas de stock.");
  const minimum = Number(settings.data?.minimum_per_platform ?? DEFAULT_STOCK_MINIMUM);
  const safeMinimum = Number.isFinite(minimum) ? Math.max(1, Math.min(999, Math.floor(minimum))) : DEFAULT_STOCK_MINIMUM;
  const archived = released.map(row => ({ ...row, status: "expired", archived_sale: true }));
  return stockDashboardSummary([...current, ...archived], businessToday(), safeMinimum);
}

export async function countShopCases(businessId: string, module: "requests" | "reports") {
  const rows = await readRecords(module);
  return rows.filter(row => row.data.shopId === businessId && (module === "reports"
    ? row.status !== "resolved"
    : ["pending", "in_progress"].includes(row.status))).length;
}
