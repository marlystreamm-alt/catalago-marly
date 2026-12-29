create table public.ma2_pair_warranty (
 event_id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default clock_timestamp(),
 service text not null,pair_number integer not null, stock_id uuid not null, order_ref text not null,
 previous_revision timestamptz not null, extra_cents integer not null check(extra_cents>=0),
 unique(stock_id,previous_revision)
);
alter table public.ma2_pair_warranty enable row level security;
revoke all on public.ma2_pair_warranty from public,anon,authenticated;
grant select on public.ma2_pair_warranty to service_role;
create function public.ma2_pair_replace(p_num integer,p_d uuid,p_v uuid,p_target uuid,p_dv timestamptz,p_vv timestamptz,p_user text,p_cipher text,p_cents integer,p_order text,p_previous text,p_next text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare a public.stock_items; b public.stock_items; old_time timestamptz; ord text;
begin
 perform id from public.stock_items where id in(p_d,p_v) order by id for update;
 select pedido into strict ord from ma2_pares_261226.pares where numero=p_num and disney=p_d and vix=p_v for update;
 select * into strict a from public.stock_items where id=p_d and business_id is null;
 select * into strict b from public.stock_items where id=p_v and business_id is null;
 if (p_target in(p_d,p_v) and p_d<>p_v and a.updated_at=p_dv and b.updated_at=p_vv
 and a.platform='Disney Anual' and b.platform='ViX Premium Anual'
 and a.status in ('assigned','provider_replacement') and b.status in ('assigned','provider_replacement')
 and not exists(select 1 from public.stock_items where parent_stock_id in(p_d,p_v))
 and a.parent_stock_id is null and b.parent_stock_id is null
 and not exists(select 1 from public.stock_items s where s.id in(p_d,p_v)
  and s.status='provider_replacement' and not exists(
    select 1 from public.ma2_ops_records r where r.id=s.support_case_id and r.support_stock_id=s.id
    and r.module='reports' and r.archived_at is null and r.status in('pending','in_progress')))
 and (case when p_target=p_d then a.expires_on else b.expires_on end)>=(now() at time zone 'America/Monterrey')::date and nullif(ord,'')=a.related_order_id and ord=b.related_order_id
 and a.client_name=b.client_name and a.client_whatsapp=b.client_whatsapp
 and a.protected_delivery_id is not distinct from b.protected_delivery_id
 and (a.protected_delivery_id is null or a.protected_delivery_id::text=ord)
 and length(p_next)>0
 and a.delivered_on=b.delivered_on and a.cost=35 and b.cost=25
 and length(trim(p_user)) between 1 and 250 and length(p_cipher)>0 and p_cents>=0) is not true then
 raise exception 'Revisar paquete y entrega';end if;
 if a.protected_delivery_id is null then
   update public.ma2_ops_records set payload_cipher=p_next,version=version+1,updated_at=clock_timestamp()
   where id=ord::uuid and module='requests' and status='completed' and archived_at is null and payload_cipher=p_order and p_previous='';
 else
   perform id from public.ma2_ops_records where id=ord::uuid and module='requests' and status='completed' and archived_at is null and payload_cipher=p_order for update;
   if not found then raise exception 'Pedido desactualizado'; end if;
   update public.notification_log set detail=p_next where id=ord::uuid and channel='protected_delivery'
    and kind='delivery' and delivery_business_id is null and status='active' and detail=p_previous and length(p_previous)>0;
 end if;
 if not found then raise exception 'Entrega desactualizada'; end if;
 old_time:=case when p_target=p_d then p_dv else p_vv end;
 update public.stock_items set username=trim(p_user),password_cipher=p_cipher,updated_at=clock_timestamp()
 where id=p_target and business_id is null and updated_at=old_time;
 if not found then raise exception 'Acceso desactualizado'; end if;
 insert into public.ma2_pair_warranty(service,pair_number,stock_id,order_ref,previous_revision,extra_cents)
 values(case when p_target=p_d then a.platform else b.platform end,p_num,p_target,ord,old_time,p_cents);
 insert into public.stock_history(stock_id,business_id,action,detail)
 values(p_target,null,'Garantía','Paquete #'||p_num||' · Reemplazo de acceso sin cambio de vigencia');
 return true;
end $$;
revoke all on function public.ma2_pair_replace(integer,uuid,uuid,uuid,timestamptz,timestamptz,text,text,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.ma2_pair_replace(integer,uuid,uuid,uuid,timestamptz,timestamptz,text,text,integer,text,text,text) to service_role;
