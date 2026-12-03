-- Include Caja and contracted-store expiry notices in the existing snapshot.
-- Capture all recoverable business and user state in one consistent snapshot.
-- Authentication sessions and rate-limit windows are intentionally excluded.
create or replace function public.ma2_backup_snapshot_v3()
returns json
language sql stable security invoker
set search_path = ''
as $$
select (left(json_build_object(
  'app_backups', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.app_backups t),
  'catalog_app_state', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.catalog_app_state t),
  'contract_renewals', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.contract_renewals t),
  'cyberdocs_integration_state', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.cyberdocs_integration_state t),
  'cyberdocs_order_events', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.cyberdocs_order_events t),
  'cyberdocs_orders', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.cyberdocs_orders t),
  'cyberdocs_webhook_events', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.cyberdocs_webhook_events t),
  'directory_menu_requests', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.directory_menu_requests t),
  'entity_versions', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.entity_versions t),
  'ma2_customer_accounts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_customer_accounts t),
  'ma2_customer_identity_uses', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_customer_identity_uses t),
  'ma2_customer_orders', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_customer_orders t),
  'ma2_cyberdocs_contact_names', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_cyberdocs_contact_names t),
  'ma2_finance_accounts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_finance_accounts t),
  'ma2_finance_cuts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_finance_cuts t),
  'ma2_finance_debts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_finance_debts t),
  'ma2_finance_moves', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_finance_moves t),
  'ma2_ops_records', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_ops_records t),
  'ma2_paid_document_claims', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_paid_document_claims t),
  'ma2_platform_gallery', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_platform_gallery t),
  'ma2_pos_products', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_pos_products t),
  'ma2_pos_registers', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_pos_registers t),
  'ma2_pos_sales', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_pos_sales t),
  'ma2_pos_shifts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_pos_shifts t),
  'ma2_product_prices', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_product_prices t),
  'ma2_recharge_config', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_recharge_config t),
  'ma2_recharge_events', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_recharge_events t),
  'ma2_recharge_requests', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_recharge_requests t),
  'ma2_released_stock_sales', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_released_stock_sales t),
  'ma2_report_replacements', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_report_replacements t),
  'ma2_report_settings', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_report_settings t),
  'ma2_shop_licenses', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_shop_licenses t),
  'ma2_wallet_entries', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.ma2_wallet_entries t)
)::text, -1) || ',' || substring(json_build_object(
  'martgor_finance_automation_settings', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_finance_automation_settings t),
  'martgor_finance_period_reports', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_finance_period_reports t),
  'martgor_shop_expiry_notices', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_shop_expiry_notices t),
  'martgor_shop_finance_accounts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_shop_finance_accounts t),
  'martgor_shop_finance_cuts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_shop_finance_cuts t),
  'martgor_shop_finance_debts', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_shop_finance_debts t),
  'martgor_shop_finance_moves', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.martgor_shop_finance_moves t),
  'menu_admins', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_admins t),
  'menu_audit', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_audit t),
  'menu_backups', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_backups t),
  'menu_businesses', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_businesses t),
  'menu_categories', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_categories t),
  'menu_items', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_items t),
  'menu_spaces', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_spaces t),
  'menu_subscriptions', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.menu_subscriptions t),
  'notification_log', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.notification_log t),
  'notification_settings', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.notification_settings t),
  'orders', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.orders t),
  'protected_deliveries', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.protected_deliveries t),
  'protected_delivery_events', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.protected_delivery_events t),
  'push_subscriptions', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.push_subscriptions t),
  'stock_alert_settings', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.stock_alert_settings t),
  'stock_history', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.stock_history t),
  'stock_items', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.stock_items t),
  'subscription_renewals', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.subscription_renewals t),
  'system_activity', (select coalesce(json_agg(row_to_json(t)), '[]'::json) from public.system_activity t)
)::text from 2))::json;
$$;
revoke all on function public.ma2_backup_snapshot_v3() from public, anon, authenticated;
grant execute on function public.ma2_backup_snapshot_v3() to service_role;

alter function public.ma2_backup_snapshot_v3() set statement_timeout to '18s';
notify pgrst, 'reload schema';
