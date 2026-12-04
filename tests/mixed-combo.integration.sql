begin;
do $$
declare
  client uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  complete uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  version_at timestamptz := now();
  today date := (now() at time zone 'America/Monterrey')::date;
  units jsonb;
begin
  insert into public.ma2_ops_records(id, module, title, status, payload_cipher)
  values (client, 'clients', 'QA combo mixto', 'active', 'fixture');

  insert into public.stock_items
    (id, platform, username, password_cipher, stock_kind, account_type, updated_at, status, duration_months, starts_on_sale, provider_expires_on)
  values
    (profile, 'QA perfil', 'fixture', 'fixture', 'profile', 'Perfil', version_at, 'available', 1, true, today + 31),
    (complete, 'QA completa', 'fixture', 'fixture', 'complete', 'Completa', version_at, 'available', 3, true, today - 1);

  units := jsonb_build_array(
    jsonb_build_object('id', profile, 'version', version_at, 'price', 55),
    jsonb_build_object('id', complete, 'version', version_at, 'price', 0, 'gift', true)
  );

  begin
    perform public.ma2_assign_stock_combo_wallet(receipt, client, 1, 'QA cliente', '', 'QA combo', 'mixed', units, 'fixture', null);
    raise exception using errcode = 'ZX001', message = 'Se aceptó una cuenta con proveedor vencido';
  exception when raise_exception then
    if exists (select 1 from public.ma2_ops_records where id = receipt)
      or exists (select 1 from public.stock_items where id in (profile, complete) and status <> 'available') then
      raise exception 'Se modificó una parte del combo rechazado';
    end if;
  end;

  update public.stock_items set provider_expires_on = today + 100 where id = complete;

  perform public.ma2_assign_stock_combo_wallet(receipt, client, 1, 'QA cliente', '', 'QA combo', 'mixed', units, 'fixture', 'fixture');
  perform public.ma2_assign_stock_combo_wallet(receipt, client, 1, 'QA cliente', '', 'QA combo', 'mixed', units, 'fixture', 'fixture');

  if (select count(*) from public.ma2_ops_records where id = receipt and status = 'completed') <> 1
    or (select count(*) from public.stock_items where id in (profile, complete) and status = 'assigned'
      and related_order_id = receipt::text and protected_delivery_id = receipt) <> 2
    or (select sum(sale_price) from public.stock_items where id in (profile, complete)) <> 55
    or (select expires_on from public.stock_items where id = profile) <> (today + interval '1 month')::date
    or (select expires_on from public.stock_items where id = complete) <> (today + interval '3 months')::date
    or (select count(*) from public.stock_history where stock_id = complete and detail like 'Obsequio de combo%') <> 1
    or (select count(*) from public.stock_history where stock_id in (profile, complete)) <> 2 then
    raise exception 'Combo mixto, obsequio, vigencias o reintento incorrectos';
  end if;
end;
$$;
rollback;
