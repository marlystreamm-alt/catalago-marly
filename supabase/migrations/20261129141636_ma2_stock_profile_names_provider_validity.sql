alter table public.stock_items add column if not exists profile_name text, add column if not exists provider_expires_on date;
notify pgrst,'reload schema';
