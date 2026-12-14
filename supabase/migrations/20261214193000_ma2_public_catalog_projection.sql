-- Keep the raw table private. Project from the same row on every read so
-- all catalog writers and restores are reflected without a second snapshot.
create or replace function public.ma2_public_catalog(p_tier text)
returns table(state jsonb, updated_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'version', source.state->'version',
    'catalogs', coalesce((
      select jsonb_object_agg(c.id, case
        when c.value->'hidden' = 'true'::jsonb and jsonb_typeof(c.value->'services') = 'array'
          then '{"hidden":true,"services":[]}'::jsonb
        else coalesce((
          select jsonb_object_agg(f.key, f.value)
          from jsonb_each(case when jsonb_typeof(c.value) = 'object' then c.value else '{}'::jsonb end) f
          where f.key in ('name','subtitle','spaceType','appearance','imageUrl','whatsappNumber',
            'individualWhatsappEnabled','commercialFieldsEnabled','hidden','sectionLabels','sectionTabs','categories')
        ), '{}'::jsonb) || case when jsonb_typeof(c.value->'services') = 'array' then
          jsonb_build_object('services', coalesce((
            select jsonb_agg(case when service.value->'active' = 'false'::jsonb then
              '{"active":false}'::jsonb
            else coalesce((
              select jsonb_object_agg(field.key, field.value)
              from jsonb_each(case when jsonb_typeof(service.value) = 'object' then service.value else '{}'::jsonb end) field
              where field.key in ('id','name','price','priceText','categoryId','subsectionId','sectionId',
                'description','devices','profiles','delivery','warranty','active','favorite','icon','plan',
                'users','vigencia','requirements','sortIndex','pricingMonths','onRequest')
                or (c.value->>'spaceType' in ('directory','menu','marketplace') and
                  (field.key in ('personalWhatsappEnabled','linkedMenuUrl','serviceDays','businessHours',
                    'address','mapsUrl','homeDelivery','paymentMethods') or
                    (field.key = 'whatsapp' and service.value->'personalWhatsappEnabled' = 'true'::jsonb)))
            ), '{}'::jsonb) end order by service.ordinality)
            from jsonb_array_elements(c.value->'services') with ordinality service(value, ordinality)
          ), '[]'::jsonb))
        else '{}'::jsonb end
      end)
      from jsonb_each(case when jsonb_typeof(source.state->'catalogs') = 'object'
        then source.state->'catalogs' else '{}'::jsonb end) c(id, value)
      where c.id <> 'cyberdoc'
        and (c.id = case when p_tier = 'reseller' then 'revendedores' else 'clientes' end
          or (c.id not in ('clientes','revendedores') and c.value->>'spaceType' in ('directory','menu','marketplace')
            and c.value->'hidden' is distinct from 'true'::jsonb))
    ), '{}'::jsonb)
  ), source.updated_at
  from public.catalog_app_state source
  where source.id = 1;
$$;

revoke all on function public.ma2_public_catalog(text) from public, anon, authenticated;
grant execute on function public.ma2_public_catalog(text) to service_role;
