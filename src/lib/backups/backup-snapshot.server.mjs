// Explicit recoverable application scope. Sessions and short-lived rate limits are excluded.
// One SQL statement provides a single MVCC snapshot. No writes or restore operations.
export const BACKUP_TABLES = Object.freeze([
  ...(process.env.MA2_PLANNER === "enabled" ? ["ma2_planner"] : []),
  "app_backups",
  "catalog_app_state",
  "contract_renewals",
  "cyberdocs_integration_state",
  "cyberdocs_order_events",
  "cyberdocs_orders",
  "cyberdocs_webhook_events",
  "directory_menu_requests",
  "entity_versions",
  "ma2_customer_accounts",
  "ma2_customer_identity_uses",
  "ma2_customer_orders",
  "ma2_cyberdocs_contact_names",
  "ma2_finance_accounts",
  "ma2_finance_cuts",
  "ma2_finance_debts",
  "ma2_finance_moves",
  "ma2_ops_records",
  "ma2_paid_document_claims",
  "ma2_platform_gallery",
  "ma2_pos_products",
  "ma2_pos_registers",
  "ma2_pos_sales",
  "ma2_pos_shifts",
  "ma2_product_prices",
  "ma2_recharge_config",
  "ma2_recharge_events",
  "ma2_recharge_requests",
  "ma2_released_stock_sales",
  "ma2_report_replacements",
  "ma2_report_settings",
  "ma2_shop_licenses",
  "ma2_wallet_entries",
  "martgor_finance_automation_settings",
  "martgor_finance_period_reports",
  "martgor_shop_expiry_notices",
  "martgor_shop_finance_accounts",
  "martgor_shop_finance_cuts",
  "martgor_shop_finance_debts",
  "martgor_shop_finance_moves",
  "menu_admins",
  "menu_audit",
  "menu_backups",
  "menu_businesses",
  "menu_categories",
  "menu_items",
  "menu_spaces",
  "menu_subscriptions",
  "notification_log",
  "notification_settings",
  "orders",
  "protected_deliveries",
  "protected_delivery_events",
  "push_subscriptions",
  "stock_alert_settings",
  "stock_history",
  "stock_items",
  "subscription_renewals",
  "system_activity",
]);
export async function readSnapshot(db, alternate = false) {
  const rpc = alternate ? "ma2_backup_snapshot_alternate_v1" : "ma2_backup_snapshot_v3";
  const { data, error } = BACKUP_TABLES.includes("ma2_planner")
    ? await db.rpc("ma2_snapshot_planner_v1", {use_alternate:alternate})
    : await db.rpc(rpc);
  if (error || !data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Snapshot unavailable");
  const keys = Object.keys(data).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...BACKUP_TABLES].sort()))
    throw new Error("Snapshot scope mismatch");
  for (const name of BACKUP_TABLES)
    if (!Array.isArray(data[name])) throw new Error("Invalid snapshot table");
  return {
    kind: "martgor-business-data",
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    tables: data,
  };
}
