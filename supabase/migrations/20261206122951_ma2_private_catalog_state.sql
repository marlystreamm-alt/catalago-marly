-- The raw catalog contains administrator history and multiple price tiers.
drop policy if exists catalog_app_state_public_read on public.catalog_app_state;
revoke all on table public.catalog_app_state from public, anon, authenticated;
