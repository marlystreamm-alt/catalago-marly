-- Seed the private pilot from the retail catalog in one transaction.
do $$
declare
  pilot_id uuid;
  catalog_id uuid;
  catalog_appearance jsonb;
begin
  if not exists (
    select 1 from public.ma2_product_prices where published and retail_cents is not null
  ) then
    raise exception 'El catálogo principal no tiene productos publicados para copiar';
  end if;

  select state -> 'catalogs' -> 'clientes' -> 'appearance'
    into catalog_appearance
    from public.catalog_app_state
    where id = 1;
  if jsonb_typeof(catalog_appearance) is distinct from 'object' then
    catalog_appearance := '{}'::jsonb;
  end if;

  insert into public.menu_businesses (
    slug, name, plan_name, active, access_suspended, features, logo_url, appearance
  ) values (
    'martgor-piloto', 'Martgor · Tienda piloto', 'Piloto', false, true,
    '{"show_whatsapp":false,"show_address":false}'::jsonb,
    coalesce(catalog_appearance ->> 'logoImage', ''), catalog_appearance
  )
  on conflict (slug) do nothing
  returning id into pilot_id;

  if pilot_id is null then
    if exists (
      select 1 from public.menu_businesses b
      join public.menu_spaces s on s.business_id = b.id
      where b.slug = 'martgor-piloto' and b.plan_name = 'Piloto'
        and s.slug = 'martgor-piloto'
    ) then
      return;
    end if;
    raise exception 'La dirección martgor-piloto ya está en uso';
  end if;

  insert into public.menu_spaces (business_id, kind, name, subtitle, slug)
  values (pilot_id, 'catalog', 'Martgor · Tienda piloto', 'Catálogo', 'martgor-piloto')
  returning id into catalog_id;

  with groups(kind, label, position) as (
    values ('profile', 'Perfiles', 0), ('complete', 'Cuentas completas', 1),
      ('catalog-request-ia-creatividad', 'IA y creatividad', 2),
      ('catalog-request-tramites', 'Trámites', 3), ('other', 'Otros servicios', 4)
  ), products as (
    select product_key, name, description, image, retail_cents, months,
      case when kind in ('profile','complete','catalog-request-ia-creatividad','catalog-request-tramites')
        then kind else 'other' end as catalog_kind
    from public.ma2_product_prices
    where published and retail_cents is not null
  ), categories as (
    insert into public.menu_categories (business_id, space_id, name, sort_index)
    select pilot_id, catalog_id, g.label, g.position from groups g
    where exists (select 1 from products p where p.catalog_kind = g.kind)
    returning id, sort_index
  )
  insert into public.menu_items (
    business_id, space_id, category_id, name, description, price, image_url, available, sort_index
  )
  select pilot_id, catalog_id, c.id,
    case when p.catalog_kind in ('profile', 'complete') and p.months > 0
      then p.name || ' · ' || p.months || case when p.months = 1 then ' mes' else ' meses' end
      else p.name end,
    coalesce(p.description, ''), p.retail_cents / 100.0, coalesce(p.image, ''), true,
    row_number() over (partition by c.id order by p.name, p.months, p.product_key)
  from products p
  join groups g on g.kind = p.catalog_kind
  join categories c on c.sort_index = g.position;
end
$$;
