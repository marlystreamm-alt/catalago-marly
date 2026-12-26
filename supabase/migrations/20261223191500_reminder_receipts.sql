begin;
-- Old callers cannot set notified_at speculatively.
drop function public.ma2_due_reminders();
alter table public.ma2_planner drop constraint planner_slot,
 add constraint planner_minute check (extract(second from reminder)=0 and reminder < time '24:00'),
 add column reminder_attempts smallint not null default 0,
 add column reminder_claim uuid,
 add column retry_after timestamptz,
 add column reminder_failure text;
create function public.ma2_claim_reminders() returns table(claim uuid,qty integer)
language sql volatile security invoker set search_path='' as $$
 with batch as (select gen_random_uuid() as token),
 eligible as (
   select id from public.ma2_planner
   where not done and notified_at is null and reminder is not null and reminder_attempts<4
     and due+reminder <= (now() at time zone 'America/Monterrey')
     and due+reminder > (now() at time zone 'America/Monterrey') - interval '24 hours'
     and (retry_after is null or retry_after<=now())
   order by due,reminder,id limit 100 for update skip locked
 ), reserved as (
   update public.ma2_planner p set reminder_claim=batch.token,
     reminder_attempts=reminder_attempts+1,retry_after=now()+interval '3 minutes'
   from eligible,batch where p.id=eligible.id returning reminder_claim
 )
 select reminder_claim,count(*)::integer from reserved group by reminder_claim
$$;
create function public.ma2_finish_reminders(p_claim uuid,p_accepted boolean)
returns integer language sql volatile security invoker set search_path='' as $$
 with finished as (
  update public.ma2_planner set reminder_claim=null,
    notified_at=case when p_accepted then now() else null end,
    reminder_failure=case when p_accepted then null when reminder_attempts>=4 then 'exhausted' else 'retry' end,
    retry_after=case when not p_accepted and reminder_attempts<4 then now()+
      case reminder_attempts when 1 then interval '2 minutes' when 2 then interval '5 minutes' else interval '15 minutes' end end
  where reminder_claim=p_claim and notified_at is null returning id
 ) select count(*)::integer from finished
$$;
revoke all on function public.ma2_claim_reminders(),public.ma2_finish_reminders(uuid,boolean) from public,anon,authenticated;
grant execute on function public.ma2_claim_reminders(),public.ma2_finish_reminders(uuid,boolean) to service_role;
commit;
