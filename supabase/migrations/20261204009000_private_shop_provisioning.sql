alter table public.menu_businesses
  add column strict_modules boolean not null default false,
  add column owner_email text not null default '',
  add column service_kind text check (service_kind in ('store','catalog','menu','directory'));
alter table public.admin_sessions
  add column owner_business_id uuid references public.menu_businesses(id) on delete cascade;
create index admin_sessions_owner_business_idx on public.admin_sessions(owner_business_id)
  where owner_business_id is not null;

-- References inside a catalogue and inventory must belong to the same business.
alter table public.menu_spaces add unique (business_id,id);
alter table public.menu_categories add unique (business_id,space_id,id);
alter table public.menu_categories add constraint menu_category_space_scope
  foreign key(business_id,space_id) references public.menu_spaces(business_id,id) not valid;
alter table public.menu_categories add constraint menu_category_parent_scope
  foreign key(business_id,space_id,parent_id) references public.menu_categories(business_id,space_id,id) not valid;
alter table public.menu_items add constraint menu_item_space_scope
  foreign key(business_id,space_id) references public.menu_spaces(business_id,id) not valid;
alter table public.menu_items add constraint menu_item_category_scope
  foreign key(business_id,space_id,category_id) references public.menu_categories(business_id,space_id,id) not valid;

-- Null business identifies MA². IS NOT DISTINCT FROM preserves that scope.
create function public.martgor_guard_stock_parent_scope() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if new.parent_stock_id is not null and not exists (
    select 1 from public.stock_items
    where id=new.parent_stock_id and id<>new.id and business_id is not distinct from new.business_id
  ) then raise exception 'El perfil debe pertenecer a una cuenta de la misma tienda.'; end if;
  return new;
end $$;
create trigger martgor_guard_stock_parent_scope before insert or update of business_id,parent_stock_id
on public.stock_items for each row execute function public.martgor_guard_stock_parent_scope();

create function public.martgor_create_empty_shop(p_shop jsonb) returns public.menu_businesses
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  shop public.menu_businesses;
  slug_value text := p_shop->>'slug';
  service text := p_shop->>'service_kind';
begin
  if service is null or service not in ('store','catalog','menu','directory') then raise exception 'Selecciona el tipo de servicio.'; end if;
  if slug_value is null or slug_value !~ '^[a-z0-9][a-z0-9-]{2,59}$' or slug_value in (
    'ma2','acceso','api','contratar','cuenta','cliente','demo','e','m','mi-catalogo','plataforma','recuperar-acceso','tienda'
  ) then raise exception 'Elige una dirección exclusiva para el negocio.'; end if;
  if length(btrim(coalesce(p_shop->>'name',''))) not between 1 and 120 then
    raise exception 'Nombre de negocio inválido.'; end if;
  if exists(select 1 from public.menu_spaces where slug=slug_value) then
    raise exception 'La dirección ya está en uso.'; end if;

  insert into public.menu_businesses(
    slug,name,owner_name,owner_email,whatsapp,address,notes,sort_index,
    plan_name,renewal_price,billing_day,allowed_spaces,contract_started_on,expires_on,
    active,access_suspended,strict_modules,service_kind,grace_days,appearance,features
  ) values (
    slug_value,btrim(p_shop->>'name'),coalesce(p_shop->>'owner_name',''),coalesce(p_shop->>'owner_email',''),
    coalesce(p_shop->>'whatsapp',''),coalesce(p_shop->>'address',''),coalesce(p_shop->>'notes',''),coalesce((p_shop->>'sort_index')::int,0),
    coalesce(p_shop->>'plan_name','Plan base'),coalesce((p_shop->>'renewal_price')::numeric,0),(p_shop->>'billing_day')::int,
    coalesce((p_shop->>'allowed_spaces')::int,1),coalesce((p_shop->>'contract_started_on')::date,(now() at time zone 'America/Monterrey')::date),
    (p_shop->>'expires_on')::date,coalesce((p_shop->>'active')::boolean,false),false,service='store',service,0,
    '{"palette":"perla"}'::jsonb,
    case when service='store' then '{}'::jsonb else jsonb_build_object('catalog_manage',true,service||'_module',true) end
  ) returning * into shop;
  if service<>'store' then
    insert into public.menu_spaces(business_id,kind,name,subtitle,slug)
      values(shop.id,service,shop.name,'',shop.slug);
  end if;
  return shop;
end $$;

revoke all on function public.martgor_guard_stock_parent_scope(), public.martgor_create_empty_shop(jsonb) from public,anon,authenticated;
grant execute on function public.martgor_create_empty_shop(jsonb) to service_role;
notify pgrst,'reload schema';

alter table public.menu_admins
  add column delegated_features jsonb,
  add column credentials_issued_at timestamptz;
notify pgrst,'reload schema';

create function public.martgor_record_contract_renewal(
  p_business uuid,p_previous date,p_new date,p_billing integer,p_amount numeric,p_note text
) returns public.menu_businesses language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  shop public.menu_businesses;
begin
  if p_new is null or p_new<=(now() at time zone 'America/Monterrey')::date
    or p_amount is null or p_amount<0 or p_billing not between 1 and 31 then
    raise exception 'Renovación inválida.';
  end if;
  update public.menu_businesses set expires_on=p_new,billing_day=p_billing,active=true,access_suspended=false
    where id=p_business and expires_on is not distinct from p_previous returning * into shop;
  if not found then raise exception 'La contratación cambió. Actualiza antes de renovar.'; end if;
  insert into public.contract_renewals(business_id,previous_expires_on,new_expires_on,amount,note)
    values(p_business,p_previous,p_new,p_amount,p_note);
  return shop;
end $$;

revoke all on function public.martgor_record_contract_renewal(uuid,date,date,integer,numeric,text) from public,anon,authenticated;
grant execute on function public.martgor_record_contract_renewal(uuid,date,date,integer,numeric,text) to service_role;
notify pgrst,'reload schema';

alter table public.notification_log
  add column delivery_business_id uuid references public.menu_businesses(id) on delete restrict;
create index notification_protected_delivery_business_idx on public.notification_log(delivery_business_id,created_at desc)
  where channel='protected_delivery' and delivery_business_id is not null;
notify pgrst,'reload schema';
