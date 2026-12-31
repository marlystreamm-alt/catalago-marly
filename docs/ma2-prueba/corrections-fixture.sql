-- Standalone synthetic schema for exercising transaction semantics, not production DDL.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create table public.ma2_ops_records (
 id uuid primary key, module text not null, title text not null, status text not null, payload_cipher text not null,
 version integer not null default 1, archived_at timestamptz, updated_at timestamptz not null default now(),
 price_tier text, credit_mode text
);
create table public.stock_items (
 id uuid primary key,business_id uuid,platform text,account_type text,stock_kind text,parent_stock_id uuid,
 username text,password_cipher text,client_name text,client_whatsapp text,status text,delivered_on date,expires_on date,
 provider_expires_on date,cost numeric,sale_price numeric,related_order_id text,renewal_status text,
 renewal_notified_at timestamptz,protected_delivery_id uuid,starts_on_sale boolean,updated_at timestamptz not null default now(),
 support_case_id uuid,family_hold_case_id uuid,package_access_hashes text[]
);
create table public.stock_history(id uuid primary key default gen_random_uuid(),stock_id uuid,business_id uuid,action text,detail text);
create table public.ma2_released_stock_sales (
 id uuid primary key default gen_random_uuid(), stock_id uuid,business_id uuid,platform text,account_type text,
 stock_kind text,parent_stock_id uuid,client_name text,client_whatsapp text,delivered_on date,expires_on date,
 sale_price numeric,cost numeric,related_order_id text,unique(stock_id,related_order_id,delivered_on)
);
create table public.notification_log(id uuid primary key,channel text,status text,detail text,delivery_business_id uuid);
create table public.cyberdocs_orders(id uuid primary key default gen_random_uuid(),stock_item_id uuid,notification_order_id uuid,protected_delivery_id uuid,whatsapp text);
create table public.protected_deliveries(id uuid primary key default gen_random_uuid(),whatsapp text);
do $$ declare t text; begin
 foreach t in array array['ma2_wallet_entries','ma2_customer_accounts','ma2_customer_orders','ma2_customer_invitations','ma2_activation_requests','ma2_recharge_requests','menu_admins']
 loop execute format('create table public.%I(id uuid primary key default gen_random_uuid(),client_id uuid,stock_id uuid)',t);end loop;
end $$;
grant usage on schema public to service_role;
grant select,insert,update,delete on all tables in schema public to service_role;
