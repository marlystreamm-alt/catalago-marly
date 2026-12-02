create table public.martgor_shop_finance_accounts (
  business_id uuid not null references public.menu_businesses(id),
  id uuid not null default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  opening_cents bigint not null default 0,
  created_at timestamptz not null default now(),
  primary key (business_id, id),
  unique (business_id, name)
);

create table public.martgor_shop_finance_moves (
  business_id uuid not null,
  id uuid not null,
  kind text not null check (kind in ('income', 'expense', 'transfer')),
  account_id uuid not null,
  to_account_id uuid,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  category text not null check (length(trim(category)) between 1 and 100),
  note text not null default '',
  reference text not null default '',
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (business_id, id),
  foreign key (business_id, account_id)
    references public.martgor_shop_finance_accounts(business_id, id),
  foreign key (business_id, to_account_id)
    references public.martgor_shop_finance_accounts(business_id, id),
  check ((kind = 'transfer' and to_account_id is not null and to_account_id <> account_id)
    or (kind <> 'transfer' and to_account_id is null))
);

create table public.martgor_shop_finance_cuts (
  business_id uuid not null,
  id uuid not null,
  account_id uuid not null,
  cut_on date not null,
  expected_cents bigint not null,
  counted_cents bigint not null,
  created_at timestamptz not null default now(),
  primary key (business_id, id),
  foreign key (business_id, account_id)
    references public.martgor_shop_finance_accounts(business_id, id)
);

create table public.martgor_shop_finance_debts (
  business_id uuid not null references public.menu_businesses(id),
  id uuid not null,
  kind text not null check (kind in ('receivable', 'payable')),
  name text not null check (length(trim(name)) between 1 and 150),
  amount_cents bigint not null check (amount_cents > 0),
  due_on date,
  note text not null default '',
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (business_id, id)
);

create index on public.martgor_shop_finance_moves (business_id, account_id, occurred_on);
create index on public.martgor_shop_finance_moves (business_id, to_account_id, occurred_on);
create index on public.martgor_shop_finance_cuts (business_id, account_id, cut_on);

alter table public.martgor_shop_finance_accounts enable row level security;
alter table public.martgor_shop_finance_moves enable row level security;
alter table public.martgor_shop_finance_cuts enable row level security;
alter table public.martgor_shop_finance_debts enable row level security;
revoke all on public.martgor_shop_finance_accounts, public.martgor_shop_finance_moves,
  public.martgor_shop_finance_cuts, public.martgor_shop_finance_debts from public, anon, authenticated;
grant select, insert on public.martgor_shop_finance_accounts, public.martgor_shop_finance_cuts to service_role;
grant select, insert, update on public.martgor_shop_finance_moves, public.martgor_shop_finance_debts to service_role;

create function public.martgor_shop_finance_cut(
  p_business uuid, p_id uuid, p_account uuid, p_day date, p_counted bigint
) returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  insert into public.martgor_shop_finance_cuts (
    business_id, id, account_id, cut_on, expected_cents, counted_cents
  )
  select a.business_id, p_id, a.id, p_day,
    a.opening_cents + coalesce(sum(
      case when m.to_account_id = a.id or m.kind = 'income'
        then m.amount_cents else -m.amount_cents end
    ), 0), p_counted
  from public.martgor_shop_finance_accounts a
  left join public.martgor_shop_finance_moves m
    on m.business_id = a.business_id
    and (m.account_id = a.id or m.to_account_id = a.id)
    and m.voided_at is null and m.occurred_on <= p_day
  where a.business_id = p_business and a.id = p_account
  group by a.business_id, a.id
  on conflict (business_id, id) do nothing;
$$;

revoke all on function public.martgor_shop_finance_cut(uuid, uuid, uuid, date, bigint)
  from public, anon, authenticated;
grant execute on function public.martgor_shop_finance_cut(uuid, uuid, uuid, date, bigint)
  to service_role;
