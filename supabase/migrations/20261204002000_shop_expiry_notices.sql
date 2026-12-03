create table public.martgor_shop_expiry_notices (
  business_id uuid not null references public.menu_businesses(id),
  expires_on date not null,
  days_before integer not null check (days_before in (5, 2, 1)),
  created_at timestamptz not null default now(),
  primary key (business_id, expires_on, days_before)
);

alter table public.martgor_shop_expiry_notices enable row level security;
revoke all on public.martgor_shop_expiry_notices from public, anon, authenticated;
grant select, insert on public.martgor_shop_expiry_notices to service_role;

create function public.martgor_record_shop_expiry_notices()
returns integer language sql security invoker set search_path = '' as $$
  with clock as (
    select (now() at time zone 'America/Monterrey')::date as today
  ), inserted as (
    insert into public.martgor_shop_expiry_notices (business_id, expires_on, days_before)
    select b.id, b.expires_on, b.expires_on - clock.today
    from public.menu_businesses b cross join clock
    where b.active and not b.access_suspended and b.slug <> 'ma2' and b.expires_on - clock.today in (5, 2, 1)
    on conflict (business_id, expires_on, days_before) do nothing
    returning 1
  )
  select count(*)::integer from inserted;
$$;

revoke execute on function public.martgor_record_shop_expiry_notices() from public, anon, authenticated;
grant execute on function public.martgor_record_shop_expiry_notices() to service_role;
