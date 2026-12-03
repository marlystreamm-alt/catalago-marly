begin;
do $$
declare
  stock uuid := gen_random_uuid();
  order_id uuid := gen_random_uuid();
  old_order uuid := gen_random_uuid();
  customer uuid := gen_random_uuid();
  document uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  version timestamptz;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
    values(customer,'clients','Cliente de prueba','active','fixture');
  insert into public.notification_log(id,channel,status,detail)
    values(document,'protected_delivery','active','fixture');
  insert into public.stock_items(id,platform,account_type,stock_kind,username,password_cipher,status,
    client_name,client_whatsapp,delivered_on,expires_on,provider_expires_on,sale_price,cost,related_order_id,protected_delivery_id)
    values(stock,'ViX anual','Completa','complete','fixture-outcomes@example.test','fixture','expired',
      'Cliente de prueba','520000000001',today-30,today-1,today+45,75,30,order_id::text,document)
    returning updated_at into version;
  insert into public.ma2_customer_orders(id,client_id,stock_id,amount_cents,title,detail,expires_on)
    values(order_id,customer,stock,7500,'ViX','{}',today-1),(old_order,customer,stock,7000,'ViX anterior','{}',today-100);

  perform public.ma2_confirm_stock_renewal(stock,null,version,today+30);
  if not exists(select 1 from public.stock_items where id=stock and status='assigned' and client_whatsapp='520000000001'
      and sale_price=75 and cost=30 and expires_on=today+30 and delivered_on=today-30)
    or not exists(select 1 from public.ma2_customer_orders where id=order_id and expires_on=today+30 and amount_cents=7500)
    or not exists(select 1 from public.ma2_customer_orders where id=old_order and expires_on=today-100)
  then raise exception 'La renovación no preservó la venta o modificó otro pedido'; end if;

  select updated_at into version from public.stock_items where id=stock;
  perform public.ma2_review_stock(stock,null,version,'verified_invalid',null,'revoked fixture',null);
  if not exists(select 1 from public.stock_items where id=stock and status='expired' and renewal_status='Sin suscripción'
      and client_whatsapp='520000000001' and expires_on=today+30 and sale_price=75 and cost=30)
    or not exists(select 1 from public.notification_log where id=document and status='revoked')
    or not exists(select 1 from public.ma2_customer_orders where id=order_id and expires_on<today)
  then raise exception 'La baja no conservó el historial o dejó el acceso habilitado'; end if;
  if exists(select 1 from public.ma2_released_stock_sales where stock_id=stock)
  then raise exception 'Una baja no debe liberar la venta'; end if;

  select updated_at into version from public.stock_items where id=stock;
  perform public.ma2_release_stock_unit(stock,null,version,today+45,null);
  if not exists(select 1 from public.stock_items where id=stock and status='available' and client_whatsapp=''
      and delivered_on is null and related_order_id='' and expires_on=today+45)
    or not exists(select 1 from public.ma2_released_stock_sales where stock_id=stock and related_order_id=order_id::text
      and delivered_on=today-30 and expires_on=today+30 and sale_price=75 and cost=30)
  then raise exception 'La liberación no devolvió el stock o perdió la venta original'; end if;
  begin
    perform public.ma2_release_stock_unit(stock,null,version,today+45,null);
    raise exception 'Aceptó una acción obsoleta' using errcode='XX000';
  exception when raise_exception then null; end;
  if (select count(*) from public.ma2_released_stock_sales where stock_id=stock) <> 1
    or exists(select 1 from public.ma2_wallet_entries where client_id=customer)
    or has_function_privilege('anon','public.ma2_confirm_stock_renewal(uuid,uuid,timestamptz,date)','execute')
  then raise exception 'La operación duplicó historia, tocó saldo o concedió acceso anónimo'; end if;
end $$;
rollback;

begin;
do $$
declare
  shop uuid := gen_random_uuid();
  unrelated uuid := gen_random_uuid();
  unit uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  version timestamptz;
begin
  insert into public.menu_businesses(id,name) values(shop,'Tienda de prueba'),(unrelated,'Otra tienda de prueba');
  insert into public.stock_items(id,business_id,platform,account_type,stock_kind,username,password_cipher,status,
    client_name,client_whatsapp,delivered_on,expires_on,sale_price,cost)
  values(unit,shop,'Prueba','Completa','complete','scoped-release@example.test','fixture',
    'expired','Cliente de prueba','520000000002',today-45,today-15,70,25)
  returning updated_at into version;
  begin
    perform public.ma2_release_stock_unit(unit,unrelated,version,today+30,null);
    raise exception 'Aceptó la tienda equivocada' using errcode='XX000';
  exception when raise_exception then null; end;
  perform public.ma2_release_stock_unit(unit,shop,version,today+30,null);
  if not exists(select 1 from public.stock_items where id=unit and business_id=shop and status='available'
      and provider_expires_on=today+30)
    or not exists(select 1 from public.ma2_released_stock_sales where stock_id=unit and business_id=shop and cost=25 and sale_price=70)
  then raise exception 'La liberación no conservó el ámbito y venta de la tienda'; end if;
end $$;
rollback;
