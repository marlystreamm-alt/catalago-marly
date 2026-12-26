begin;
alter table public.ma2_planner
  add column series_id uuid,
  add column reminder time,
  add column notified_at timestamptz,
  add constraint planner_slot check (extract(second from reminder)=0 and extract(minute from reminder)::int % 15=0),
  add constraint planner_series_day unique(series_id,due);
create index ma2_planner_upcoming on public.ma2_planner(due,reminder)
 where not done and reminder is not null and notified_at is null;
create function public.ma2_due_reminders()
returns integer language sql volatile security invoker set search_path='' as $$
  with claimed as (
    update public.ma2_planner set notified_at=now()
    where not done and notified_at is null and reminder is not null
      and due=(now() at time zone 'America/Monterrey')::date
      and reminder<=(now() at time zone 'America/Monterrey')::time
    returning id
  ) select count(*)::integer from claimed
$$;
revoke all on function public.ma2_due_reminders() from public,anon,authenticated;
grant execute on function public.ma2_due_reminders() to service_role;
commit;
