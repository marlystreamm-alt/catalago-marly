create table public.martgor_finance_automation_settings (
  scope_key text primary key,
  enabled boolean not null default true,
  last_run_on date,
  run_at time not null default time '00:30',
  check (extract(minute from run_at)::int % 15 = 0 and extract(second from run_at) = 0)
);

create table public.martgor_finance_period_reports (
  scope_key text not null,
  account_id uuid not null,
  account_name text not null,
  period text not null check (period in ('daily','weekly','monthly')),
  starts_on date not null,
  ends_on date not null,
  income_cents bigint not null,
  expense_cents bigint not null,
  expected_cents bigint not null,
  counted_cents bigint,
  unresolved_notices integer not null,
  definitive boolean not null,
  generated_at timestamptz not null default clock_timestamp(),
  primary key (scope_key, period, ends_on, account_id)
);

alter table public.martgor_finance_automation_settings enable row level security;
alter table public.martgor_finance_period_reports enable row level security;
revoke all on public.martgor_finance_automation_settings, public.martgor_finance_period_reports from public, anon, authenticated;
grant select, insert, update on public.martgor_finance_automation_settings, public.martgor_finance_period_reports to service_role;

-- Link a bank notice only when a previously posted movement and the evidence uniquely identify each other.
create function public.martgor_finance_link_verified_notices(p_day date)
returns integer language plpgsql security invoker set search_path=public,pg_temp as $$
declare match_row record; linked int := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('ma2-finance-daily-cut',0));
  for match_row in
    with notices as (
      select finance_key, finance_direction,
        min(amount_cents) as amount, min(btrim(reference)) as reference,
        min((received_at at time zone 'America/Monterrey')::date) as day
      from public.ma2_recharge_events
      where received_at >= ((p_day - 14)::timestamp at time zone 'America/Monterrey')
        and received_at < ((p_day + 1)::timestamp at time zone 'America/Monterrey')
        and finance_key is not null and finance_direction in ('income','expense')
      group by finance_key,finance_direction
      having bool_and((finance_direction='expense' or verified) and coalesce(amount_cents,0)>0 and length(btrim(coalesce(reference,'')))>0)
        and count(distinct amount_cents)=1 and count(distinct btrim(reference))=1
        and count(distinct (received_at at time zone 'America/Monterrey')::date)=1
    ), candidates as (
      select n.*,m.id,m.account_id,
        count(*) over (partition by n.finance_key,n.finance_direction) as moves_for_notice,
        count(*) over (partition by m.id) as notices_for_move
      from notices n join public.ma2_finance_moves m
        on m.kind=n.finance_direction and m.amount_cents=n.amount and btrim(m.reference)=n.reference and m.occurred_on=n.day
      where m.voided_at is null
    )
    select c.* from candidates c
    join public.ma2_finance_moves m on m.id=c.id
    where moves_for_notice=1 and notices_for_move=1 and m.source_key is null
      and not exists(select 1 from public.ma2_finance_moves other where other.source_key='bank-mail:'||c.finance_direction||':'||c.finance_key)
      and not exists(
        select 1 from public.ma2_recharge_events e
        join public.ma2_wallet_entries w on w.request_id in(e.request_id,e.id) and w.kind='recharge'
        join public.ma2_finance_moves prior on prior.source_key='recharge:'||w.id::text and prior.voided_at is null
        where e.finance_key=c.finance_key and e.status='credited'
      )
    order by c.id
  loop
    -- Reuse the transaction that validates and links an existing movement. A manual ID forbids inserting a cash entry.
    begin
      perform public.ma2_finance_match_bank_email(
        match_row.id,match_row.finance_key,match_row.finance_direction,match_row.account_id,match_row.id,false
      );
      linked := linked + 1;
    exception when raise_exception or unique_violation then
      -- Leave inconsistent or already linked evidence for review without blocking the remaining reports.
      continue;
    end;
  end loop;
  return linked;
end
$$;

create or replace function public.ma2_finance_generate_daily_cuts(p_at timestamptz default clock_timestamp()) returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
declare local_now timestamp; target date; affected integer; scheduled_at time;
begin
  local_now:=p_at at time zone 'America/Monterrey';
  if not coalesce((select enabled from public.martgor_finance_automation_settings where scope_key='main'),true) then return 0; end if;
  scheduled_at := greatest(time '00:30',coalesce((select run_at from public.martgor_finance_automation_settings where scope_key='main'),time '00:30'));
  if local_now::time<scheduled_at or local_now::time-scheduled_at>=interval '90 minutes' then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('ma2-finance-daily-cut',0));
  target:=local_now::date-1;
  insert into public.ma2_finance_cuts(account_id,cut_on,expected_cents,counted_cents,automatic,income_cents,expense_cents,transfer_in_cents,transfer_out_cents)
    select a.id,target,t.expected,null,true,t.income,t.expense,t.transfer_in,t.transfer_out
      from public.ma2_finance_accounts a cross join lateral public.ma2_finance_cut_totals(a.id,target) t where (a.created_at at time zone 'America/Monterrey')::date<=target
      and not exists(select 1 from public.ma2_finance_cuts c where c.account_id=a.id and c.cut_on=target)
      on conflict(account_id,cut_on) where automatic do nothing;
  get diagnostics affected=row_count;return affected;
end; $$;

create function public.martgor_finance_generate_period_reports(p_at timestamptz default clock_timestamp())
returns integer language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  local_now timestamp := p_at at time zone 'America/Monterrey';
  due text[];
  generated int;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('martgor-finance-periods',0)) then return 0; end if;
  select array_agg(scopes.scope_key) into due from (
    select 'main'::text as scope_key where exists(select 1 from public.ma2_finance_accounts)
    union
    select b.id::text from public.menu_businesses b
    where b.active and not b.access_suspended and b.slug<>'ma2'
      and (b.expires_on is null or b.expires_on+coalesce(b.grace_days,0)>=local_now::date)
      and exists(select 1 from public.martgor_shop_finance_accounts a where a.business_id=b.id)
  ) scopes left join public.martgor_finance_automation_settings s using (scope_key)
  where coalesce(s.enabled,true) and local_now::time>=coalesce(s.run_at,time '00:30')
    and (s.last_run_on is null or s.last_run_on<local_now::date);
  -- Keep the established manual confirmation workflow for the main daily draft.
  perform public.ma2_finance_generate_daily_cuts(p_at);
  if due is null then return 0; end if;
  if 'main'=any(due) then
    perform public.martgor_finance_link_verified_notices(local_now::date);
  end if;

  with accounts as (
    select 'main'::text as scope_key,id,name,opening_cents,created_at from public.ma2_finance_accounts
    union all
    select b.id::text,a.id,a.name,a.opening_cents,a.created_at
    from public.martgor_shop_finance_accounts a join public.menu_businesses b on b.id=a.business_id
  ), due_accounts as (
    select * from accounts where scope_key=any(due)
  ), periods(period,starts_on,ends_on) as (
    values ('daily',local_now::date-1,local_now::date-1),
      ('weekly',date_trunc('week',local_now)::date-7,date_trunc('week',local_now)::date-1),
      ('monthly',(date_trunc('month',local_now)-interval '1 month')::date,date_trunc('month',local_now)::date-1)
  ), candidates as (
    select a.*,p.period,p.starts_on,p.ends_on from due_accounts a cross join periods p
    where (a.created_at at time zone 'America/Monterrey')::date<=p.ends_on
    union
    select a.*,old.period,old.starts_on,old.ends_on from due_accounts a
    join public.martgor_finance_period_reports old on old.scope_key=a.scope_key and old.account_id=a.id
      and not old.definitive and old.ends_on>=local_now::date-90
  ), ledger as (
    select 'main'::text as scope_key,account_id,to_account_id,kind,amount_cents,occurred_on
    from public.ma2_finance_moves where voided_at is null
    union all
    select business_id::text,account_id,to_account_id,kind,amount_cents,occurred_on
    from public.martgor_shop_finance_moves where voided_at is null
  ), evidence as (
    select 'main'::text as scope_key,account_id,cut_on,expected_cents,counted_cents,confirmed_at as recorded_at
    from public.ma2_finance_cuts where deleted_at is null and confirmed_at is not null
    union all
    select business_id::text,account_id,cut_on,expected_cents,counted_cents,created_at
    from public.martgor_shop_finance_cuts
  ), bank_groups as (
    select coalesce(finance_key,transfer_key,source_key) as key,coalesce(finance_direction,'income') as kind,
      min((received_at at time zone 'America/Monterrey')::date) as day,
      count(distinct amount_cents) filter(where amount_cents>0) as amounts
    from public.ma2_recharge_events
    where finance_direction is not null or (verified and status in ('review','credited'))
    group by 1,2
  ), unresolved as (
    select b.* from bank_groups b
    where b.amounts<>1 or not exists (
      select 1 from public.ma2_finance_moves m
      where m.voided_at is null and (
        m.source_key='bank-mail:'||b.kind||':'||b.key or
        (b.kind='income' and exists(
          select 1 from public.ma2_recharge_events e join public.ma2_wallet_entries w
            on w.request_id in(e.request_id,e.id) and w.kind='recharge'
          where e.verified and e.status='credited' and coalesce(e.finance_key,e.transfer_key,e.source_key)=b.key
            and m.source_key='recharge:'||w.id::text
        ))
      )
    )
  ), calculations as (
    select c.*, totals.income, totals.expense, c.opening_cents+totals.net as expected,
      verified_cut.expected_cents as cut_expected, verified_cut.counted_cents as counted,
      case when c.scope_key='main' then (select count(*)::int from unresolved u where u.day between c.starts_on and c.ends_on) else 0 end as notice_count
    from candidates c
    cross join lateral (
      select coalesce(sum(l.amount_cents) filter(where l.occurred_on>=c.starts_on and l.kind='income'),0)::bigint as income,
        coalesce(sum(l.amount_cents) filter(where l.occurred_on>=c.starts_on and l.kind='expense'),0)::bigint as expense,
        coalesce(sum(case when l.to_account_id=c.id or l.kind='income' then l.amount_cents else -l.amount_cents end),0)::bigint as net
      from ledger l
      where l.scope_key=c.scope_key and (l.account_id=c.id or l.to_account_id=c.id) and l.occurred_on<=c.ends_on
    ) totals
    left join lateral (
      select e.expected_cents,e.counted_cents from evidence e
      where e.scope_key=c.scope_key and e.account_id=c.id and e.cut_on=c.ends_on
      order by recorded_at desc limit 1
    ) verified_cut on true
  )
  insert into public.martgor_finance_period_reports(scope_key,account_id,account_name,period,starts_on,ends_on,income_cents,expense_cents,expected_cents,counted_cents,unresolved_notices,definitive)
  select scope_key,id,name,period,starts_on,ends_on,income,expense,expected,counted,notice_count,
    coalesce(counted=expected and cut_expected=expected and notice_count=0,false) from calculations
  on conflict(scope_key,period,ends_on,account_id) do update set
    account_name=excluded.account_name,income_cents=excluded.income_cents,expense_cents=excluded.expense_cents,
    expected_cents=excluded.expected_cents,counted_cents=excluded.counted_cents,
    unresolved_notices=excluded.unresolved_notices,definitive=excluded.definitive,generated_at=clock_timestamp()
  where not martgor_finance_period_reports.definitive and
    (martgor_finance_period_reports.income_cents,martgor_finance_period_reports.expense_cents,martgor_finance_period_reports.expected_cents,
     martgor_finance_period_reports.counted_cents,martgor_finance_period_reports.unresolved_notices,martgor_finance_period_reports.definitive)
    is distinct from (excluded.income_cents,excluded.expense_cents,excluded.expected_cents,excluded.counted_cents,excluded.unresolved_notices,excluded.definitive);
  get diagnostics generated=row_count;
  insert into public.martgor_finance_automation_settings(scope_key,last_run_on)
  select unnest(due),local_now::date
  on conflict(scope_key) do update set last_run_on=excluded.last_run_on;
  return generated;
end
$$;

revoke all on function public.martgor_finance_link_verified_notices(date), public.martgor_finance_generate_period_reports(timestamptz) from public, anon, authenticated;
grant execute on function public.martgor_finance_link_verified_notices(date), public.martgor_finance_generate_period_reports(timestamptz) to service_role;
notify pgrst,'reload schema';
