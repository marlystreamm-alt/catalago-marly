begin;
do $$
declare
  a public.menu_businesses;
  b public.menu_businesses;
  standalone public.menu_businesses;
  space_a uuid;
  space_b uuid;
  category_a uuid;
  stock_a uuid;
  marker text := 'qa-'||left(gen_random_uuid()::text,12);
begin
  a:=public.martgor_create_empty_shop(jsonb_build_object('slug',marker||'-a','name','Tienda ficticia A','service_kind','store'));
  b:=public.martgor_create_empty_shop(jsonb_build_object('slug',marker||'-b','name','Tienda ficticia B','service_kind','store'));
  if a.id=b.id or a.active or not a.strict_modules or a.features<>'{}'::jsonb or a.appearance<>'{"palette":"perla"}'::jsonb
    or a.service_kind<>'store' or exists(select 1 from public.menu_spaces where business_id in(a.id,b.id)) then
    raise exception 'El alta de una tienda debe ser aislada, sin módulos ni datos heredados.';
  end if;
  foreach marker in array array['catalog','menu','directory'] loop
    standalone:=public.martgor_create_empty_shop(jsonb_build_object('slug','fixture-'||marker||'-'||left(gen_random_uuid()::text,10),
      'name','Servicio ficticio','service_kind',marker));
    if standalone.service_kind<>marker or standalone.strict_modules
      or not exists(select 1 from public.menu_spaces where business_id=standalone.id and kind=marker)
      or exists(select 1 from public.menu_items where business_id=standalone.id) then
      raise exception 'El alta independiente debe crear solo el servicio seleccionado.';
    end if;
  end loop;

  insert into public.menu_spaces(business_id,kind,name,slug) values(a.id,'catalog','Catálogo ficticio',a.slug||'-cat') returning id into space_a;
  insert into public.menu_spaces(business_id,kind,name,slug) values(b.id,'catalog','Catálogo ficticio',b.slug||'-cat') returning id into space_b;
  insert into public.menu_categories(business_id,space_id,name) values(a.id,space_a,'Categoría ficticia') returning id into category_a;
  begin
    insert into public.menu_items(business_id,space_id,name) values(b.id,space_a,'Producto ficticio');
    raise exception 'Se aceptó una sección de otra tienda.';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.menu_items(business_id,space_id,category_id,name) values(b.id,space_b,category_a,'Producto ficticio');
    raise exception 'Se aceptó una categoría de otra tienda.';
  exception when foreign_key_violation then null; end;
  insert into public.stock_items(business_id,platform,username) values(a.id,'Stock ficticio','stock@example.invalid') returning id into stock_a;
  begin
    insert into public.stock_items(business_id,platform,stock_kind,parent_stock_id) values(b.id,'Stock ficticio','profile',stock_a);
    raise exception 'Se aceptó un perfil de otra tienda.' using errcode='XX000';
  exception when raise_exception then null; end;
  begin
    insert into public.stock_items(business_id,platform,stock_kind,parent_stock_id) values(null,'Stock ficticio MA²','profile',stock_a);
    raise exception 'Se aceptó un perfil de tienda en MA².' using errcode='XX000';
  exception when raise_exception then null; end;
  perform public.martgor_record_contract_renewal(a.id,null,(now() at time zone 'America/Monterrey')::date+30,3,100,'Fixture');
  if not exists(select 1 from public.contract_renewals where business_id=a.id and amount=100)
    or exists(select 1 from public.contract_renewals where business_id=b.id) then
    raise exception 'La renovación debe quedar vinculada al contrato correcto.';
  end if;
  if has_function_privilege('anon','public.martgor_create_empty_shop(jsonb)','execute')
    or has_function_privilege('authenticated','public.martgor_create_empty_shop(jsonb)','execute') then
    raise exception 'Solo el servidor puede crear negocios.';
  end if;
end $$;
rollback;
