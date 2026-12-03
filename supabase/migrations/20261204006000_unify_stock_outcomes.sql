alter table public.ma2_released_stock_sales add column if not exists related_order_id text;

-- Preserve the original sale and stock validity while closing customer access.
create or replace function public.ma2_review_stock(
  p_id uuid,p_business uuid,p_version timestamptz,p_action text,p_expiry date,p_document text,p_reason text
)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  s public.stock_items;
  today date:=(now() at time zone 'America/Monterrey')::date;
  next_status text;
  reason_text text;
  early_cancellation boolean:=p_action in ('early_cancel','early_cancel_collective');
begin
  if p_action='early_cancel_collective' and p_business is not null then
    raise exception 'La baja colectiva solo está disponible para el inventario principal.';
  end if;
  if early_cancellation then
    if p_reason is null or btrim(p_reason)='' then raise exception 'Indica el motivo de la baja anticipada.';end if;
    if length(btrim(p_reason))>500 then raise exception 'El motivo no puede superar 500 caracteres.';end if;
    reason_text:=left(btrim(p_reason),500);
  end if;

  select * into s from public.stock_items where id=p_id and business_id is not distinct from p_business for update;
  if not found or s.updated_at is distinct from p_version then raise exception 'La cuenta cambió. Actualiza el inventario.';end if;

  if p_action='nonrenewal' and s.status in ('assigned','expiring','expired') then
    next_status:=case when s.status='expired' or s.expires_on<today then 'expired' else 'review' end;
  elsif p_action in ('verified_invalid','early_cancel') or (p_action='early_cancel_collective' and p_business is null) then
    next_status:='expired';
  elsif p_action='verified_release' then
    if p_expiry is null or p_expiry<=today or s.account_type='split_parent' or s.username='' or s.password_cipher='' then raise exception 'Verifica los accesos y la vigencia antes de liberar.';end if;
    if s.status in ('assigned','expiring','client_replacement','provider_replacement') and (s.expires_on is null or s.expires_on>today) then raise exception 'Hay un perfil aún asignado o en reposición. Revisa su vigencia antes de liberar.';end if;
    next_status:='available';
  elsif p_action='expire' and s.status='review' then next_status:='expired';
  elsif p_action='release' and s.status='review' then
    if p_expiry is null or p_expiry<=today or s.account_type='split_parent' or exists(select 1 from public.stock_items where parent_stock_id=s.id) or s.username='' or s.password_cipher='' then raise exception 'Comprueba el acceso y registra una vigencia futura antes de liberar.';end if;
    if s.expires_on is not null and s.expires_on<today then raise exception 'La cuenta ya venció; márcala como vencida.';end if;
    next_status:='available';
  else raise exception 'La cuenta no se encuentra en el estado requerido.';end if;

  if next_status='available' or next_status='expired' then
    update public.ma2_customer_orders set expires_on=least(coalesce(expires_on,today-1),today-1)
    where id::text=s.related_order_id and stock_id=s.id and business_id is not distinct from p_business;
    if p_business is null then
      update public.cyberdocs_orders set expires_on=least(coalesce(expires_on,today-1),today-1),renewal_status=case when p_action='verified_invalid' then 'Sin suscripción' else 'No renovó' end,updated_at=clock_timestamp()
      where stock_item_id=s.id and (id::text=s.related_order_id or notification_order_id::text=s.related_order_id
        or (s.protected_delivery_id is not null and protected_delivery_id=s.protected_delivery_id));
    end if;
    if s.protected_delivery_id is not null
      and not exists(select 1 from public.stock_items x where x.id<>s.id and x.protected_delivery_id=s.protected_delivery_id
        and x.status in ('assigned','expiring','review','client_replacement','provider_replacement')
        and (x.expires_on is null or x.expires_on>=today))
      and p_document is not null then
      update public.notification_log set status='revoked',detail=p_document
      where id=s.protected_delivery_id and channel='protected_delivery';
    end if;
  end if;

  if next_status='available' then
    if s.delivered_on is not null then
      insert into public.ma2_released_stock_sales(stock_id,business_id,platform,account_type,stock_kind,parent_stock_id,client_name,client_whatsapp,delivered_on,expires_on,sale_price,cost,related_order_id)
      values(s.id,s.business_id,s.platform,s.account_type,s.stock_kind,s.parent_stock_id,s.client_name,s.client_whatsapp,s.delivered_on,s.expires_on,coalesce(s.sale_price,0),coalesce(s.cost,0),nullif(s.related_order_id,''));
    end if;
    update public.stock_items set status='available',client_name='',client_whatsapp='',delivered_on=null,related_order_id='',protected_delivery_id=null,
      expires_on=p_expiry,starts_on_sale=false,renewal_status='Acceso verificado',renewal_notified_at=null,updated_at=clock_timestamp() where id=s.id;
  else
    update public.stock_items set status=next_status,
      renewal_status=case when early_cancellation then 'Baja anticipada' when p_action='verified_invalid' then 'Sin suscripción'
        when next_status='review' then 'No renovó · Validar cuenta' else 'No renovó' end,
      renewal_notified_at=null,updated_at=clock_timestamp() where id=s.id;
  end if;

  insert into public.stock_history(stock_id,business_id,action,detail)
  values(s.id,s.business_id,
    case p_action when 'early_cancel' then 'baja anticipada individual' when 'early_cancel_collective' then 'baja anticipada colectiva'
      when 'verified_release' then 'liberado' when 'release' then 'liberado' when 'nonrenewal' then 'validación' else 'vencido' end,
    case when early_cancellation then
      'Motivo: '||reason_text||' · Fecha de baja: '||today::text
      ||' · Vigencia cliente original: '||coalesce(s.expires_on::text,'Sin fecha')
      ||' · Vigencia proveedor original: '||coalesce(s.provider_expires_on::text,'Sin fecha')
      ||' · Entrega: '||coalesce(s.delivered_on::text,'Sin fecha')
      ||' · Cliente: '||coalesce(nullif(s.client_name,''),'Sin nombre')
      ||' · Pedido: '||coalesce(nullif(s.related_order_id,''),'Sin pedido')
    else 'No renovación · '||coalesce(s.related_order_id,'')||' · '||s.client_name end);
  return next_status;
end $$;

create function public.ma2_confirm_stock_renewal(
  p_id uuid, p_business uuid, p_version timestamptz, p_expiry date
)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  unit public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  select * into unit from public.stock_items
    where id=p_id and business_id is not distinct from p_business for update;
  if not found or unit.updated_at is distinct from p_version then
    raise exception 'La cuenta cambió. Actualiza el inventario.';
  end if;
  if unit.status not in ('assigned','expiring','expired','review')
    or (coalesce(unit.client_name,'')='' and unit.delivered_on is null)
    or unit.account_type='split_parent'
    or exists(select 1 from public.stock_items where parent_stock_id=unit.id)
    or unit.renewal_status in ('Sin suscripción','Baja anticipada') then
    raise exception 'La cuenta ya no tiene una asignación que se pueda renovar.';
  end if;
  if p_expiry is null or p_expiry<=today or p_expiry<=unit.expires_on then
    raise exception 'Elige una fecha posterior a hoy y al vencimiento actual.';
  end if;

  update public.stock_items set expires_on=p_expiry,status='assigned',
    renewal_status='Renovado',renewal_notified_at=null,updated_at=clock_timestamp() where id=unit.id;
  update public.ma2_customer_orders set expires_on=p_expiry
    where id::text=unit.related_order_id and stock_id=unit.id and business_id is not distinct from p_business;

  if p_business is null then
    update public.orders set status='atendido',attended_at=clock_timestamp()
      where id in (
        select renewal_notification_order_id from public.cyberdocs_orders
        where stock_item_id=unit.id and (id::text=unit.related_order_id or notification_order_id::text=unit.related_order_id
          or (unit.protected_delivery_id is not null and protected_delivery_id=unit.protected_delivery_id))
      );
    update public.cyberdocs_orders set expires_on=p_expiry,renewal_status='Renovado',renewal_alerted_for=null,
      renewal_notification_order_id=null,updated_at=clock_timestamp()
      where stock_item_id=unit.id and (id::text=unit.related_order_id or notification_order_id::text=unit.related_order_id
        or (unit.protected_delivery_id is not null and protected_delivery_id=unit.protected_delivery_id));
  end if;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(unit.id,unit.business_id,'renovado','Vigencia anterior: '||coalesce(unit.expires_on::text,'Sin fecha')||' · Vence: '||p_expiry::text);
  return 'assigned';
end $$;

-- Preserve the already published single-unit RPC and offer the same rule for contracted shops.
create function public.ma2_release_stock_unit(
  p_id uuid, p_business uuid, p_version timestamptz, p_expiry date, p_document text
)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  unit public.stock_items;
  result text;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  if p_business is null then
    return public.ma2_release_renewed_stock_unit(p_id,p_version,p_expiry,p_document);
  end if;
  select * into unit from public.stock_items where id=p_id and business_id=p_business for update;
  if not found or unit.updated_at is distinct from p_version then
    raise exception 'La cuenta cambió. Actualiza el inventario.';
  end if;
  if unit.account_type='split_parent' or exists(select 1 from public.stock_items where parent_stock_id=unit.id) then
    raise exception 'Valida los perfiles individualmente.';
  end if;
  if unit.status not in ('expired','review') and (unit.expires_on is null or unit.expires_on>=today) then
    raise exception 'La vigencia anterior todavía está activa.';
  end if;
  result := public.ma2_review_stock(p_id,p_business,p_version,'verified_release',p_expiry,p_document,null);
  if result='available' and unit.stock_kind='complete' and unit.parent_stock_id is null then
    update public.stock_items set provider_expires_on=p_expiry where id=unit.id;
  end if;
  return result;
end $$;

revoke execute on function public.ma2_confirm_stock_renewal(uuid,uuid,timestamptz,date) from public,anon,authenticated;
grant execute on function public.ma2_confirm_stock_renewal(uuid,uuid,timestamptz,date) to service_role;
revoke execute on function public.ma2_release_stock_unit(uuid,uuid,timestamptz,date,text) from public,anon,authenticated;
grant execute on function public.ma2_release_stock_unit(uuid,uuid,timestamptz,date,text) to service_role;
notify pgrst,'reload schema';
