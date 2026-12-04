alter table public.ma2_ops_records add column combo_retry text,
  add column combo_prior_links jsonb;

create function public.ma2_normalize_combo_phone(value text) returns text
language sql immutable set search_path=public,pg_temp as $$
  select case when length(digits)=10 then '52'||digits else digits end
  from (select regexp_replace(coalesce(value,''),'[^0-9]','','g') as digits) clean;
$$;

create function public.ma2_historical_combo_choices(p_phone text)
returns table(id uuid,platform text,stock_kind text,duration_months integer,expires_on date,
  username text,profile_name text,already_delivered boolean)
language sql stable security invoker set search_path=public,pg_temp as $$
 select s.id,s.platform,s.stock_kind,s.duration_months,s.expires_on,s.username,s.profile_name,s.status<>'available'
 from stock_items s
 where s.business_id is null and s.account_type<>'split_parent'
 and not exists(select 1 from stock_items child where child.parent_stock_id=s.id)
 and (s.status='available' or
   (p_phone<>'' and ma2_normalize_combo_phone(s.client_whatsapp)=p_phone and s.delivered_on is not null
     and s.status in ('assigned','expiring','expired','review')))
 order by s.platform,s.profile_name,s.id;
$$;

create function public.ma2_register_combo_delivered(
  p_request uuid,p_client uuid,p_version integer,p_name text,p_phone text,p_title text,
  p_delivered date,p_sale integer,p_items jsonb,p_payload text,p_retry text
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  item record;
  stock stock_items;
  anchor uuid;
  prior jsonb := '{}';
  previous_cents bigint := 0;
  remaining integer;
  identity_key text;
  identities text[] := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 2 and 20
    or p_delivered is null or p_delivered>(now() at time zone 'America/Monterrey')::date
    or p_sale is null or p_sale not between 0 and 100000000 or p_phone !~ '^[0-9]{11,15}$'
    or (select count(distinct x.id) from jsonb_to_recordset(p_items) x(id uuid))<>jsonb_array_length(p_items)
  then raise exception 'Revisa fechas, importe y plataformas del paquete'; end if;

  perform pg_advisory_xact_lock(hashtextextended('historical-combo:'||p_request,0));
  if exists(select 1 from ma2_ops_records where id=p_request and combo_retry=p_retry and archived_at is null) then return p_request; end if;
  perform 1 from ma2_ops_records where id=p_client and module='clients' and status='active' and version=p_version and archived_at is null for update;
  if not found then raise exception 'El cliente cambió o no está disponible'; end if;

  perform pg_advisory_xact_lock(hashtextextended('historical-stock:'||key,0))
  from (select distinct lower(trim(x.username)) as key from jsonb_to_recordset(p_items) x(username text,existing boolean)
    where not x.existing order by key) accounts;

  for item in select * from jsonb_to_recordset(p_items) x(id uuid,existing boolean,version timestamptz,
    platform text,kind text,expires date,months integer,gift boolean,username text,profile_name text,pin text,password_cipher text) order by id
  loop
    if item.kind not in ('profile','complete') or item.months not between 1 and 36
      or item.expires is null or item.expires<p_delivered or nullif(trim(item.platform),'') is null
    then raise exception 'Revisa la duración y el vencimiento de cada plataforma'; end if;
    if item.existing then
      select * into stock from stock_items where id=item.id and business_id is null for update;
      if not found or stock.updated_at is distinct from item.version or stock.account_type='split_parent'
        or exists(select 1 from stock_items child where child.parent_stock_id=stock.id)
      then raise exception 'Una cuenta cambió. Vuelve a seleccionarla'; end if;
      if stock.status<>'available' then
        if stock.status not in ('assigned','expiring','expired','review') or stock.delivered_on is null
          or ma2_normalize_combo_phone(stock.client_whatsapp)<>p_phone
        then raise exception 'Una cuenta no pertenece al cliente seleccionado'; end if;
        if exists(select 1 from ma2_ops_records r where r.combo_prior_links->>stock.id::text =
          coalesce(nullif(stock.related_order_id,''),stock.delivered_on::text) and r.archived_at is null)
          or exists(select 1 from ma2_ops_records r where r.id::text=stock.related_order_id and r.finance_sale_kind='combo')
        then raise exception 'Una cuenta ya está vinculada a otro combo'; end if;
        if item.gift and stock.sale_price>0 then raise exception 'Una venta con importe registrado no puede marcarse como obsequio'; end if;
        prior := prior || jsonb_build_object(stock.id::text,coalesce(nullif(stock.related_order_id,''),stock.delivered_on::text));
        previous_cents := previous_cents + round(coalesce(stock.sale_price,0)*100);
        continue;
      end if;
      if nullif(stock.related_order_id,'') is not null or stock.delivered_on is not null
        or stock.support_case_id is not null or stock.renewal_status='Pendiente de recuperación'
        or stock.username='' or stock.password_cipher=''
      then raise exception 'Una cuenta dejó de estar disponible'; end if;
      update stock_items set status='assigned',client_name=p_name,client_whatsapp=p_phone,delivered_on=p_delivered,
        expires_on=item.expires,duration_months=item.months,starts_on_sale=false,
        sale_price=0,related_order_id=p_request::text,updated_at=clock_timestamp() where id=item.id;
    else
      identity_key := lower(trim(item.username))||'/'||lower(trim(item.platform))||'/'||
        case when item.kind='profile' then lower(trim(coalesce(item.profile_name,''))) else '' end;
      if nullif(trim(item.username),'') is null or nullif(item.password_cipher,'') is null
        or identity_key=any(identities)
        or exists(select 1 from stock_items s where s.business_id is null and lower(trim(s.username))=lower(trim(item.username))
          and lower(trim(s.platform))=lower(trim(item.platform))
          and (item.kind='complete' or s.stock_kind='complete'
            or lower(trim(coalesce(s.profile_name,'')))=lower(trim(coalesce(item.profile_name,'')))))
      then raise exception 'La cuenta ya existe o faltan credenciales. Selecciona la cuenta existente'; end if;
      identities := array_append(identities,identity_key);
      insert into stock_items(id,platform,account_type,stock_kind,username,password_cipher,profile_name,profile_pin,
        status,client_name,client_whatsapp,delivered_on,expires_on,duration_months,starts_on_sale,sale_price,related_order_id)
      values(item.id,item.platform,case when item.kind='profile' then 'Perfil' else 'Completa' end,item.kind,
        item.username,item.password_cipher,nullif(item.profile_name,''),coalesce(item.pin,''),'assigned',p_name,p_phone,
        p_delivered,item.expires,item.months,false,0,p_request::text);
    end if;
    if not item.gift and anchor is null then anchor := item.id; end if;
    insert into stock_history(stock_id,business_id,action,detail)
      values(item.id,null,'entregado',(case when item.gift then 'Obsequio de combo · ' else 'Combo histórico · ' end)||p_request::text);
  end loop;

  remaining := p_sale-previous_cents;
  if remaining<0 or (remaining>0 and anchor is null)
    then raise exception 'El precio total no coincide con las ventas vinculadas'; end if;
  if remaining>0 then update stock_items set sale_price=remaining::numeric/100 where id=anchor; end if;
  insert into ma2_ops_records(id,module,title,status,payload_cipher,combo_retry,combo_prior_links,
    finance_sale_kind,finance_sale_cents,finance_sale_on,finance_sale_stock)
  values(p_request,'requests',p_title,'completed',p_payload,p_retry,prior,
    case when remaining>0 then 'combo' end,nullif(remaining,0),case when remaining>0 then p_delivered end,
    case when remaining>0 then anchor end);
  return p_request;
end;
$$;

revoke execute on function public.ma2_normalize_combo_phone(text) from public,anon,authenticated;
revoke execute on function public.ma2_historical_combo_choices(text) from public,anon,authenticated;
revoke execute on function public.ma2_register_combo_delivered(uuid,uuid,integer,text,text,text,date,integer,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.ma2_normalize_combo_phone(text),public.ma2_historical_combo_choices(text),
  public.ma2_register_combo_delivered(uuid,uuid,integer,text,text,text,date,integer,jsonb,text,text) to service_role;
notify pgrst,'reload schema';

create function public.ma2_assign_catalog_combo(
  p_request uuid,p_client uuid,p_client_version integer,p_name text,p_phone text,
  p_title text,p_kind text,p_items jsonb,p_payload text,p_document text,p_order uuid
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  pending orders;
begin
  select * into pending from orders where id=p_order and catalog_id in ('clientes','revendedores') for update;
  if not found or pending.status<>'nuevo' or exists (
    select 1 from cyberdocs_orders where notification_order_id=p_order
  ) then raise exception 'El pedido ya no está pendiente'; end if;
  if round(pending.total*100) is distinct from (
    select sum(round(item.price*100)) from jsonb_to_recordset(p_items) item(price numeric)
  ) then raise exception 'El importe debe coincidir con el total del pedido'; end if;
  perform ma2_assign_stock_combo_wallet(p_request,p_client,p_client_version,p_name,p_phone,p_title,p_kind,p_items,p_payload,p_document);
  update orders set status='atendido',attended_at=now() where id=p_order;
  return p_request;
end;
$$;
revoke execute on function public.ma2_assign_catalog_combo(uuid,uuid,integer,text,text,text,text,jsonb,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.ma2_assign_catalog_combo(uuid,uuid,integer,text,text,text,text,jsonb,text,text,uuid)
  to service_role;
notify pgrst,'reload schema';
