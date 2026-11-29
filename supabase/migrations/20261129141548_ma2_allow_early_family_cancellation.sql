CREATE OR REPLACE FUNCTION public.ma2_verify_stock_family(p_root uuid, p_members jsonb, p_action text, p_expiry date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare root public.stock_items; member public.stock_items; entry jsonb; seen int:=0; stamp timestamptz:=clock_timestamp();
begin
 if p_action not in ('verified_release','verified_invalid') then raise exception 'Acción inválida';end if;
 select * into root from public.stock_items where id=p_root and business_id is null and parent_stock_id is null for update;
 if not found then raise exception 'No se encontró la cuenta principal';end if;
 if p_action='verified_release' and (root.status not in ('expired','review') or root.account_type='split_parent') and (root.expires_on is null or root.expires_on>(now() at time zone 'America/Monterrey')::date)
 and not exists(select 1 from public.stock_items where business_id is null and parent_stock_id=p_root and (status in ('expired','review') or expires_on<=(now() at time zone 'America/Monterrey')::date))
 then raise exception 'La cuenta ya no requiere revisión';end if;
 for member in select * from public.stock_items where business_id is null and (id=p_root or parent_stock_id=p_root) order by id for update loop
  select value into entry from jsonb_array_elements(p_members) where value->>'id'=member.id::text;
  if entry is null or (entry->>'version')::timestamptz is distinct from member.updated_at then raise exception 'Alguna cuenta o perfil cambió. Actualiza la lista.';end if;
  seen:=seen+1;
 end loop;
 if seen<>jsonb_array_length(p_members) then raise exception 'La lista de perfiles cambió. Actualiza la lista.';end if;
 for member in select * from public.stock_items where business_id is null and (id=p_root or parent_stock_id=p_root) order by id loop
  select value into entry from jsonb_array_elements(p_members) where value->>'id'=member.id::text;
  if member.id=p_root and seen>1 and p_action='verified_release' then
   update public.stock_items set expires_on=p_expiry,renewal_status='Acceso verificado',renewal_notified_at=null,updated_at=stamp where id=p_root;
  else
   perform public.ma2_review_stock(member.id,null,member.updated_at,p_action,p_expiry,entry->>'document');
   if p_action='verified_invalid' then
    insert into public.stock_history(stock_id,business_id,action,detail) values(member.id,null,'baja anticipada colectiva','Sin suscripción · Vigencia anterior: '||coalesce(member.expires_on::text,'Sin fecha')||' · Fecha: '||(stamp at time zone 'America/Monterrey')::date::text);
   end if;
  end if;
 end loop;
end $function$;
revoke all on function public.ma2_verify_stock_family(uuid,jsonb,text,date) from public,anon,authenticated;
grant execute on function public.ma2_verify_stock_family(uuid,jsonb,text,date) to service_role;
notify pgrst,'reload schema';
