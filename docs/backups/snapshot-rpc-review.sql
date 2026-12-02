-- Review copy of the deployed snapshot RPC. No data mutations.
begin;
-- Capture all recoverable business and user state in one consistent snapshot.
-- Authentication sessions and rate-limit windows are intentionally excluded.
create or replace function public.ma2_backup_snapshot_v1()
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
select jsonb_build_object(
  'app_backups', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.app_backups t),
  'catalog_app_state', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.catalog_app_state t),
  'contract_renewals', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.contract_renewals t),
  'cyberdocs_integration_state', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cyberdocs_integration_state t),
  'cyberdocs_order_events', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cyberdocs_order_events t),
  'cyberdocs_orders', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cyberdocs_orders t),
  'cyberdocs_webhook_events', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cyberdocs_webhook_events t),
  'directory_menu_requests', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.directory_menu_requests t),
  'entity_versions', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.entity_versions t),
  'ma2_customer_accounts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_customer_accounts t),
  'ma2_customer_identity_uses', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_customer_identity_uses t),
  'ma2_customer_orders', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_customer_orders t),
  'ma2_cyberdocs_contact_names', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_cyberdocs_contact_names t),
  'ma2_finance_accounts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_finance_accounts t),
  'ma2_finance_cuts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_finance_cuts t),
  'ma2_finance_debts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_finance_debts t),
  'ma2_finance_moves', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_finance_moves t),
  'ma2_ops_records', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_ops_records t),
  'ma2_paid_document_claims', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_paid_document_claims t),
  'ma2_platform_gallery', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_platform_gallery t),
  'ma2_product_prices', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_product_prices t),
  'ma2_recharge_config', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_recharge_config t),
  'ma2_recharge_events', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_recharge_events t),
  'ma2_recharge_requests', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_recharge_requests t),
  'ma2_released_stock_sales', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_released_stock_sales t),
  'ma2_report_replacements', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_report_replacements t),
  'ma2_report_settings', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_report_settings t),
  'ma2_shop_licenses', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_shop_licenses t),
  'ma2_wallet_entries', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.ma2_wallet_entries t),
  'menu_admins', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_admins t),
  'menu_audit', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_audit t),
  'menu_backups', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_backups t),
  'menu_businesses', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_businesses t),
  'menu_categories', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_categories t),
  'menu_items', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_items t),
  'menu_spaces', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_spaces t),
  'menu_subscriptions', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.menu_subscriptions t),
  'notification_log', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.notification_log t),
  'notification_settings', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.notification_settings t),
  'orders', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.orders t),
  'protected_deliveries', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.protected_deliveries t),
  'protected_delivery_events', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.protected_delivery_events t),
  'push_subscriptions', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.push_subscriptions t),
  'stock_alert_settings', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.stock_alert_settings t),
  'stock_history', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.stock_history t),
  'stock_items', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.stock_items t),
  'subscription_renewals', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.subscription_renewals t),
  'system_activity', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.system_activity t)
);
$$;
revoke all on function public.ma2_backup_snapshot_v1() from public, anon, authenticated;
grant execute on function public.ma2_backup_snapshot_v1() to service_role;
commit;
