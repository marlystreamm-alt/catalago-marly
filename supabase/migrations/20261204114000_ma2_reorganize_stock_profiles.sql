create function public.ma2_move_profile_assignment(
  p_source uuid, p_source_version timestamptz, p_target uuid, p_target_version timestamptz,
  p_original_document text, p_new_document text
)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  source public.stock_items;
  target public.stock_items;
  origin public.stock_items;
  destination public.stock_items;
  receipt uuid;
  paid boolean;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  if p_source = p_target then raise exception 'Selecciona otro perfil.'; end if;
  perform 1 from public.stock_items where id in (p_source,p_target) and business_id is null order by id for update;
  select * into source from public.stock_items where id=p_source and business_id is null;
  select * into target from public.stock_items where id=p_target and business_id is null;
  if source.id is null or target.id is null or source.updated_at is distinct from p_source_version
    or target.updated_at is distinct from p_target_version or source.stock_kind <> 'profile' or target.stock_kind <> 'profile'
    or source.parent_stock_id is null or target.parent_stock_id is null or source.parent_stock_id = target.parent_stock_id
    or lower(trim(source.platform)) <> lower(trim(target.platform))
    or source.status not in ('assigned','expiring') or source.expires_on is null or source.expires_on < today
    or source.delivered_on is null or source.client_name = '' or source.support_case_id is not null
    or target.status <> 'available' or target.support_case_id is not null or target.delivered_on is not null
    or target.client_name <> '' or target.related_order_id <> ''
    or target.renewal_status = 'Pendiente de recuperación' then
    raise exception 'Selecciona un perfil libre de otra cuenta del mismo servicio y verifica ambas asignaciones.';
  end if;
  select * into origin from public.stock_items where id=source.parent_stock_id and business_id is null;
  select * into destination from public.stock_items where id=target.parent_stock_id and business_id is null;
  if origin.id is null or destination.id is null
    or coalesce(target.provider_expires_on,destination.provider_expires_on) is null
    or coalesce(target.provider_expires_on,destination.provider_expires_on) < source.expires_on
    or (target.expires_on is not null and target.expires_on < today)
    or target.username = '' or target.password_cipher = '' then
    raise exception 'El perfil de destino debe tener acceso y cubrir toda la vigencia del cliente.';
  end if;
  if source.related_order_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'La entrega anterior no tiene folio verificable.';
  end if;
  receipt := source.related_order_id::uuid;
  paid := exists (select 1 from public.ma2_customer_orders where id=receipt and stock_id=source.id and business_id is null);
  if paid then
    update public.ma2_customer_orders
      set detail=detail || jsonb_build_object('username',target.username,'password_cipher',target.password_cipher,
        'profilePin',target.profile_pin,'profileName',target.profile_name)
      where id=receipt and stock_id=source.id and business_id is null;
  end if;

  if source.protected_delivery_id is not null then
    if p_original_document is null or p_new_document is null then
      raise exception 'La entrega protegida cambió o pertenece a otro flujo.';
    end if;
    update public.notification_log set detail=p_new_document
      where id=source.protected_delivery_id and channel='protected_delivery' and detail=p_original_document;
    if not found then raise exception 'La entrega protegida cambió. Actualiza y vuelve a revisar.'; end if;
  elsif not paid then
    raise exception 'El folio de esta entrega requiere revisión manual.';
  end if;

  update public.stock_items set parent_stock_id=target.parent_stock_id,
    username=target.username,password_cipher=target.password_cipher,
    panel_url=target.panel_url,panel_username=target.panel_username,panel_password_cipher=target.panel_password_cipher,
    profile_pin=target.profile_pin,profile_name=target.profile_name,provider=target.provider,
    provider_expires_on=coalesce(target.provider_expires_on,destination.provider_expires_on),
    updated_at=clock_timestamp() where id=source.id;
  update public.stock_items set parent_stock_id=source.parent_stock_id,
    username=source.username,password_cipher=source.password_cipher,
    panel_url=source.panel_url,panel_username=source.panel_username,panel_password_cipher=source.panel_password_cipher,
    profile_pin=source.profile_pin,profile_name=source.profile_name,provider=source.provider,
    provider_expires_on=coalesce(source.provider_expires_on,origin.provider_expires_on),
    expires_on=coalesce(source.provider_expires_on,origin.provider_expires_on),
    updated_at=clock_timestamp() where id=target.id;
  insert into public.stock_history(stock_id,business_id,action,detail) values
    (source.id,null,'perfil reorganizado','Asignación conservada · Destino '||destination.id::text),
    (target.id,null,'perfil reorganizado','Perfil anterior disponible · Cuenta '||origin.id::text);
end;
$$;
revoke execute on function public.ma2_move_profile_assignment(uuid,timestamptz,uuid,timestamptz,text,text)
  from public,anon,authenticated;
grant execute on function public.ma2_move_profile_assignment(uuid,timestamptz,uuid,timestamptz,text,text)
  to service_role;
notify pgrst,'reload schema';
