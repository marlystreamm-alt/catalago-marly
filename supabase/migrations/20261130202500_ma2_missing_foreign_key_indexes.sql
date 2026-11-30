-- Add covering indexes for foreign-key columns reported by the Supabase performance advisor.
-- The current tables are small; this migration only adds indexes and does not change rows or balances.
-- IF NOT EXISTS makes the migration safe if an equivalent index was created manually.

create index if not exists directory_menu_requests_trial_business_idx
  on public.directory_menu_requests (trial_business_id);

create index if not exists ma2_customer_identity_uses_account_idx
  on public.ma2_customer_identity_uses (account_id);

create index if not exists ma2_customer_orders_stock_idx
  on public.ma2_customer_orders (stock_id);

create index if not exists ma2_finance_moves_account_idx
  on public.ma2_finance_moves (account_id);

create index if not exists ma2_finance_moves_to_account_idx
  on public.ma2_finance_moves (to_account_id);

create index if not exists ma2_recharge_events_request_idx
  on public.ma2_recharge_events (request_id);

create index if not exists ma2_released_stock_sales_business_idx
  on public.ma2_released_stock_sales (business_id);

create index if not exists menu_admins_client_idx
  on public.menu_admins (client_id);
