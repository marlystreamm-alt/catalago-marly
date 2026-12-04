create function public.ma2_require_paramount_access_recovery()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.business_id is null and old.stock_kind = 'profile' and old.platform ~* '^paramount'
    and old.status <> 'available' and new.status = 'available'
    and (old.delivered_on is not null or old.client_name <> '' or old.related_order_id <> ''
      or old.renewal_status = 'Pendiente de recuperación')
    and current_setting('martgor.paramount_access_recovered', true) is distinct from old.id::text then
    raise exception 'Confirma manualmente que retiraste el acceso anterior de Paramount.';
  end if;
  return new;
end;
$$;

create trigger ma2_require_paramount_access_recovery before update of status on public.stock_items
for each row execute function public.ma2_require_paramount_access_recovery();

create function public.ma2_release_paramount_profile(
  p_id uuid, p_version timestamptz, p_expiry date, p_document text, p_access_recovered boolean
)
returns text language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  unit public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  select * into unit from public.stock_items where id = p_id and business_id is null for update;
  if not found or unit.updated_at is distinct from p_version or unit.stock_kind <> 'profile'
    or unit.platform !~* '^paramount' then
    raise exception 'El perfil de Paramount cambió. Actualiza el inventario.';
  end if;
  if unit.status = 'available' or unit.support_case_id is not null
    or unit.status in ('client_replacement', 'provider_replacement')
    or (unit.status not in ('expired', 'review') and (unit.expires_on is null or unit.expires_on >= today)) then
    raise exception 'El perfil está disponible, sigue asignado o requiere atención de Soporte.';
  end if;
  if not p_access_recovered then
    if unit.renewal_status is distinct from 'Pendiente de recuperación' then
      update public.stock_items set status = 'review', renewal_status = 'Pendiente de recuperación',
        updated_at = clock_timestamp() where id = p_id;
      insert into public.stock_history(stock_id, business_id, action, detail)
      values (p_id, null, 'pendiente de recuperación', 'Paramount · el acceso anterior sigue activo.');
    end if;
    return 'review';
  end if;
  perform set_config('martgor.paramount_access_recovered', p_id::text, true);
  return public.ma2_release_renewed_stock_unit(p_id, p_version, p_expiry, p_document);
end;
$$;

create function public.ma2_restore_complete_stock(p_id uuid, p_version timestamptz)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  root public.stock_items;
  member public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
  members integer := 0;
begin
  select * into root from public.stock_items where id = p_id and business_id is null for update;
  if not found or root.updated_at is distinct from p_version or root.parent_stock_id is not null
    or root.status not in ('available', 'expired') or root.support_case_id is not null
    or root.renewal_status in ('Pendiente de recuperación','Sin suscripción','Baja anticipada') then
    raise exception 'La cuenta principal cambió o no está en condiciones de recuperarse.';
  end if;
  if root.username = '' or root.password_cipher = ''
    or root.provider_expires_on is null or root.provider_expires_on < today then
    raise exception 'Verifica credenciales y vigencia del proveedor en la cuenta principal.';
  end if;
  for member in select * from public.stock_items
    where parent_stock_id = p_id and business_id is null order by id for update
  loop
    members := members + 1;
    if member.status <> 'available' or member.support_case_id is not null
      or member.renewal_status = 'Pendiente de recuperación'
      or member.delivered_on is not null or member.client_name <> '' or member.related_order_id <> '' then
      raise exception 'Libera cada perfil y verifica los accesos anteriores antes de recuperar la cuenta completa.';
    end if;
  end loop;
  if members = 0 and (root.stock_kind <> 'profile' or root.status <> 'available') then
    raise exception 'Selecciona un perfil disponible o una cuenta con perfiles.';
  end if;
  insert into public.stock_history(stock_id, business_id, action, detail)
    select id, null, 'perfil reintegrado', 'Cuenta completa recuperada · ' || p_id::text
    from public.stock_items where parent_stock_id = p_id and business_id is null;
  update public.stock_items set parent_stock_id = null, status = 'expired',
    renewal_status = 'Integrado a completa', updated_at = clock_timestamp()
    where parent_stock_id = p_id and business_id is null;
  update public.stock_items set stock_kind = 'complete', account_type = 'Completa', status = 'available',
    expires_on = case when starts_on_sale then null else provider_expires_on end,
    renewal_status = 'Cuenta completa recuperada', updated_at = clock_timestamp()
    where id = p_id;
  insert into public.stock_history(stock_id, business_id, action, detail)
    values (p_id, null, 'cuenta completa recuperada', members::text || ' perfiles reincorporados tras verificar el acceso.');
end;
$$;

revoke execute on function public.ma2_release_paramount_profile(uuid,timestamptz,date,text,boolean) from public,anon,authenticated;
grant execute on function public.ma2_release_paramount_profile(uuid,timestamptz,date,text,boolean) to service_role;
revoke execute on function public.ma2_restore_complete_stock(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.ma2_restore_complete_stock(uuid,timestamptz) to service_role;
notify pgrst,'reload schema';
