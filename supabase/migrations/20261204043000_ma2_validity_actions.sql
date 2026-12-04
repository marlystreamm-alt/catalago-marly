-- MA² accepts a verified supplier date through the end of the recorded business day.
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
    if p_expiry is null or p_expiry<today or (p_business is not null and p_expiry=today) then
      raise exception 'Verifica la vigencia del proveedor antes de liberar.';
    end if;
    if s.account_type='split_parent' or s.username='' or s.password_cipher='' then
      raise exception 'Completa los datos de acceso en Stock o revisa cada perfil por separado.';
    end if;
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

create or replace function public.ma2_release_renewed_stock_unit(
  p_id uuid, p_version timestamptz, p_expiry date, p_document text
)
returns text language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  unit public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
  result text;
  provider_expiry date;
begin
  select * into unit from public.stock_items
    where id = p_id and business_id is null for update;

  if not found or unit.updated_at is distinct from p_version then
    raise exception 'La cuenta cambió. Actualiza el inventario.';
  end if;
  if unit.account_type = 'split_parent' or exists (
    select 1 from public.stock_items where parent_stock_id = unit.id
  ) then raise exception 'Valida los perfiles individualmente.'; end if;
  if unit.status='available' then raise exception 'La unidad ya está en Stock disponible.'; end if;
  if unit.status in ('client_replacement','provider_replacement') or unit.support_case_id is not null then
    raise exception 'Resuelve la incidencia en Soporte antes de liberar la unidad.';
  end if;
  if unit.status not in ('expired', 'review') and (unit.expires_on is null or unit.expires_on >= today) then
    raise exception 'La vigencia anterior todavía está activa.';
  end if;

  if exists (
    select 1 from public.cyberdocs_orders c where c.stock_item_id=unit.id and c.expires_on>=today
      and (c.id::text=unit.related_order_id or c.notification_order_id::text=unit.related_order_id
        or (unit.protected_delivery_id is not null and c.protected_delivery_id=unit.protected_delivery_id))
  ) then raise exception 'El pedido vinculado aún está vigente. Revisa el vencimiento del cliente.'; end if;

  select parent.provider_expires_on into provider_expiry from public.stock_items parent
    where parent.id=unit.parent_stock_id and parent.business_id is null;
  provider_expiry := coalesce(p_expiry, unit.provider_expires_on, provider_expiry);
  if provider_expiry is null or provider_expiry < today then
    raise exception 'Confirma la vigencia real del proveedor. Si la membresía terminó, selecciona Sin suscripción.';
  end if;
  result := public.ma2_review_stock(p_id, null, p_version, 'verified_release', provider_expiry, p_document, null);
  if result='available' and p_expiry is not null then
    update public.stock_items set provider_expires_on=p_expiry where id=p_id;
  end if;
  return result;
end;
$$;

create function public.ma2_renew_stock_with_payment(
  p_id uuid, p_version timestamptz, p_expiry date, p_move uuid
)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  unit public.stock_items;
  payment public.ma2_finance_moves;
  payment_key text := 'stock-renewal:' || p_id::text || ':' || p_expiry::text || ':' || extract(epoch from p_version)::text;
begin
  select * into unit from public.stock_items where id=p_id and business_id is null for update;
  if not found then raise exception 'No se encontró la asignación de MA².'; end if;

  select * into payment from public.ma2_finance_moves where id=p_move for update;
  if not found or payment.kind<>'income' or payment.voided_at is not null
    or payment.sale_payment_for is not null or length(trim(payment.reference))<3 then
    raise exception 'Selecciona un ingreso manual vigente con referencia.';
  end if;
  if payment.source_key=payment_key and unit.expires_on=p_expiry and unit.renewal_status='Renovado' then
    return 'assigned';
  end if;
  if payment.source_key is not null then raise exception 'Ese ingreso ya está vinculado a otra operación.'; end if;

  perform public.ma2_confirm_stock_renewal(p_id,null,p_version,p_expiry);
  update public.ma2_finance_moves set source_key=payment_key where id=p_move;
  insert into public.stock_history(stock_id,business_id,action,detail)
  values(p_id,null,'pago de renovación','Vigencia: '||p_expiry::text||' · Referencia: '||payment.reference);
  return 'assigned';
end $$;

revoke execute on function public.ma2_renew_stock_with_payment(uuid,timestamptz,date,uuid) from public,anon,authenticated;
grant execute on function public.ma2_renew_stock_with_payment(uuid,timestamptz,date,uuid) to service_role;
notify pgrst,'reload schema';
