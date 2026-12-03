create function public.ma2_register_historical_stock_package(
  p_request uuid, p_client uuid, p_version integer, p_name text, p_phone text,
  p_title text, p_bought date, p_delivered date, p_expires date,
  p_cost integer, p_sale integer, p_items jsonb, p_payload text
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  item record;
  units jsonb := '[]';
  recorded stock_items;
  index_in_package integer := 0;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) <> 2
    or p_bought > p_delivered or p_delivered > (now() at time zone 'America/Monterrey')::date
    or p_expires < p_delivered or p_cost < 0 or p_sale < 0
    or (select count(distinct lower(trim(x.username))) from jsonb_to_recordset(p_items) x(username text)) <> 2
  then raise exception 'Revisa fechas, importes y cuentas del paquete'; end if;

  perform pg_advisory_xact_lock(hashtextextended('historical-stock:' || lower(trim(x.username)),0))
  from jsonb_to_recordset(p_items) x(username text) order by lower(trim(x.username));

  if exists(select 1 from ma2_ops_records where id = p_request) then
    if (select count(*) from stock_items s join jsonb_to_recordset(p_items) x(username text)
        on lower(trim(s.username)) = lower(trim(x.username))
        where s.related_order_id = p_request::text and s.business_id is null
          and s.acquired_on = p_bought and s.delivered_on = p_delivered and s.expires_on = p_expires) = 2
      and (select sum(cost) = p_cost::numeric/100 and sum(sale_price) = p_sale::numeric/100
           from stock_items where related_order_id = p_request::text and business_id is null)
    then return p_request; end if;
    raise exception 'El paquete ya existe con otros datos';
  end if;

  if exists(select 1 from stock_items s join jsonb_to_recordset(p_items) x(username text)
    on lower(trim(s.username)) = lower(trim(x.username)) where s.business_id is null)
  then raise exception 'Una cuenta ya está registrada. Revisa el inventario'; end if;

  for item in select * from jsonb_to_recordset(p_items) x(id uuid,platform text,username text,password_cipher text) order by lower(trim(username))
  loop
    if nullif(item.password_cipher,'') is null or nullif(trim(item.username),'') is null
    then raise exception 'Cada cuenta debe tener credenciales cifradas'; end if;
    insert into stock_items(id,platform,account_type,stock_kind,username,password_cipher,status,
      acquired_on,duration_months,starts_on_sale,cost,sale_price)
    values(item.id,item.platform,'Completa','complete',item.username,item.password_cipher,'available',
      p_bought,greatest(1,least(36,(extract(year from age(p_expires,p_delivered))*12+extract(month from age(p_expires,p_delivered)))::integer)),
      false,(p_cost/2 + case when index_in_package=0 then p_cost%2 else 0 end)::numeric/100,
      (p_sale/2 + case when index_in_package=0 then p_sale%2 else 0 end)::numeric/100)
    returning * into recorded;
    units := units || jsonb_build_array(jsonb_build_object('id',recorded.id,'version',recorded.updated_at,'price',recorded.sale_price));
    index_in_package := index_in_package + 1;
  end loop;
  perform ma2_assign_stock_combo(p_request,p_client,p_version,p_name,p_phone,p_title,'complete',units,p_payload,null);
  update stock_items set delivered_on=p_delivered,expires_on=p_expires
    where related_order_id=p_request::text and business_id is null;
  return p_request;
end;
$$;
revoke execute on function public.ma2_register_historical_stock_package(uuid,uuid,integer,text,text,text,date,date,date,integer,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.ma2_register_historical_stock_package(uuid,uuid,integer,text,text,text,date,date,date,integer,integer,jsonb,text) to service_role;

notify pgrst, 'reload schema';
