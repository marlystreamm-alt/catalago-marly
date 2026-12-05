-- Read the same tables in one statement with an independent JSON serializer.
create or replace function public.ma2_backup_snapshot_alternate_v1()
returns json
language sql stable security invoker
set search_path = ''
set statement_timeout = '18s'
as $$
select row_to_json(snapshot) from (select
  (select coalesce(json_agg(t), '[]'::json) from public.app_backups t) as app_backups,
  (select coalesce(json_agg(t), '[]'::json) from public.catalog_app_state t) as catalog_app_state,
  (select coalesce(json_agg(t), '[]'::json) from public.contract_renewals t) as contract_renewals,
  (select coalesce(json_agg(t), '[]'::json) from public.cyberdocs_integration_state t) as cyberdocs_integration_state,
  (select coalesce(json_agg(t), '[]'::json) from public.cyberdocs_order_events t) as cyberdocs_order_events,
  (select coalesce(json_agg(t), '[]'::json) from public.cyberdocs_orders t) as cyberdocs_orders,
  (select coalesce(json_agg(t), '[]'::json) from public.cyberdocs_webhook_events t) as cyberdocs_webhook_events,
  (select coalesce(json_agg(t), '[]'::json) from public.directory_menu_requests t) as directory_menu_requests,
  (select coalesce(json_agg(t), '[]'::json) from public.entity_versions t) as entity_versions,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_customer_accounts t) as ma2_customer_accounts,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_customer_identity_uses t) as ma2_customer_identity_uses,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_customer_orders t) as ma2_customer_orders,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_cyberdocs_contact_names t) as ma2_cyberdocs_contact_names,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_finance_accounts t) as ma2_finance_accounts,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_finance_cuts t) as ma2_finance_cuts,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_finance_debts t) as ma2_finance_debts,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_finance_moves t) as ma2_finance_moves,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_ops_records t) as ma2_ops_records,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_paid_document_claims t) as ma2_paid_document_claims,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_platform_gallery t) as ma2_platform_gallery,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_pos_products t) as ma2_pos_products,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_pos_registers t) as ma2_pos_registers,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_pos_sales t) as ma2_pos_sales,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_pos_shifts t) as ma2_pos_shifts,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_product_prices t) as ma2_product_prices,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_recharge_config t) as ma2_recharge_config,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_recharge_events t) as ma2_recharge_events,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_recharge_requests t) as ma2_recharge_requests,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_released_stock_sales t) as ma2_released_stock_sales,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_report_replacements t) as ma2_report_replacements,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_report_settings t) as ma2_report_settings,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_shop_licenses t) as ma2_shop_licenses,
  (select coalesce(json_agg(t), '[]'::json) from public.ma2_wallet_entries t) as ma2_wallet_entries,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_finance_automation_settings t) as martgor_finance_automation_settings,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_finance_period_reports t) as martgor_finance_period_reports,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_shop_expiry_notices t) as martgor_shop_expiry_notices,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_shop_finance_accounts t) as martgor_shop_finance_accounts,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_shop_finance_cuts t) as martgor_shop_finance_cuts,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_shop_finance_debts t) as martgor_shop_finance_debts,
  (select coalesce(json_agg(t), '[]'::json) from public.martgor_shop_finance_moves t) as martgor_shop_finance_moves,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_admins t) as menu_admins,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_audit t) as menu_audit,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_backups t) as menu_backups,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_businesses t) as menu_businesses,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_categories t) as menu_categories,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_items t) as menu_items,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_spaces t) as menu_spaces,
  (select coalesce(json_agg(t), '[]'::json) from public.menu_subscriptions t) as menu_subscriptions,
  (select coalesce(json_agg(t), '[]'::json) from public.notification_log t) as notification_log,
  (select coalesce(json_agg(t), '[]'::json) from public.notification_settings t) as notification_settings,
  (select coalesce(json_agg(t), '[]'::json) from public.orders t) as orders,
  (select coalesce(json_agg(t), '[]'::json) from public.protected_deliveries t) as protected_deliveries,
  (select coalesce(json_agg(t), '[]'::json) from public.protected_delivery_events t) as protected_delivery_events,
  (select coalesce(json_agg(t), '[]'::json) from public.push_subscriptions t) as push_subscriptions,
  (select coalesce(json_agg(t), '[]'::json) from public.stock_alert_settings t) as stock_alert_settings,
  (select coalesce(json_agg(t), '[]'::json) from public.stock_history t) as stock_history,
  (select coalesce(json_agg(t), '[]'::json) from public.stock_items t) as stock_items,
  (select coalesce(json_agg(t), '[]'::json) from public.subscription_renewals t) as subscription_renewals,
  (select coalesce(json_agg(t), '[]'::json) from public.system_activity t) as system_activity
) as snapshot;
$$;

revoke all on function public.ma2_backup_snapshot_alternate_v1() from public, anon, authenticated;
grant execute on function public.ma2_backup_snapshot_alternate_v1() to service_role;
notify pgrst, 'reload schema';
