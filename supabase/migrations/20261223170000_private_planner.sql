begin;
create table public.ma2_planner (
 id uuid primary key,
 due date not null,
 payload_cipher text not null,
 done boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.ma2_planner enable row level security;
revoke all on public.ma2_planner from public,anon,authenticated;
grant select,insert,update on public.ma2_planner to service_role;
create index ma2_planner_due on public.ma2_planner(due,id);
-- Preserve the same transaction snapshot as the existing export.
create function public.ma2_snapshot_planner_v1(use_alternate boolean)
returns json language sql stable security invoker set search_path='' as $$
 select json_object_agg(k,v) from (
   select key as k,value as v from json_each(case when use_alternate
     then public.ma2_backup_snapshot_alternate_v1()::json
     else public.ma2_backup_snapshot_v3()::json end)
   union all select 'ma2_planner',coalesce(json_agg(t),'[]'::json) from public.ma2_planner t
 ) scope
$$;
revoke all on function public.ma2_snapshot_planner_v1(boolean) from public,anon,authenticated;
grant execute on function public.ma2_snapshot_planner_v1(boolean) to service_role;
commit;
