-- Existing businesses retain their financial access when the new flag is absent.
-- Future rows created through the database default explicitly start with the module disabled.
alter table public.menu_businesses alter column features set default ('{
  "show_prices": true, "show_photos": true, "show_descriptions": true, "show_whatsapp": true,
  "show_address": true, "edit_prices": true, "edit_item_text": true, "edit_photos": true,
  "add_items": true, "delete_items": false, "edit_categories": true, "toggle_items": true,
  "edit_business": false, "finance": false
}'::jsonb);

create or replace function public.martgor_finance_generate_period_reports(p_at timestamptz default clock_timestamp())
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
      and coalesce(b.features->>'finance','true') <> 'false'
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


notify pgrst,'reload schema';
