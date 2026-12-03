begin;
do $$
declare
  unit uuid := gen_random_uuid();
  report uuid := gen_random_uuid();
  replacement uuid := gen_random_uuid();
  original_doc uuid := gen_random_uuid();
  client uuid := gen_random_uuid();
  purchase uuid := gen_random_uuid();
  recharge_request uuid := gen_random_uuid();
  bank_event uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  version timestamptz;
  settled text;
  retried text;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
    values(client,'clients','Cliente ficticio','active','cipher');
  insert into public.notification_log(id,channel,kind,status,detail)
    values(original_doc,'protected_delivery','delivery','active','cipher');
  insert into public.stock_items(id,platform,account_type,username,password_cipher,status,client_name,client_whatsapp,
    delivered_on,expires_on,sale_price,cost,protected_delivery_id,related_order_id)
    values(unit,'Plataforma de prueba','Completa','stock-support@example.test','original-cipher','assigned',
      'Cliente ficticio','520000000001',today-5,today+25,70,25,original_doc,purchase::text) returning updated_at into version;
  insert into public.ma2_customer_orders(id,client_id,stock_id,amount_cents,title,detail,expires_on)
    values(purchase,client,unit,7000,'Plataforma de prueba','{}',today+25);

  if public.ma2_create_stock_support(unit,version,report,'Cuenta de prueba','case-cipher','snapshot-cipher') <> report
    or public.ma2_create_stock_support(unit,version,gen_random_uuid(),'Intento repetido','case-cipher','snapshot-cipher') <> report then
    raise exception 'Un reintento debe abrir el mismo reporte';
  end if;
  begin
    update public.stock_items set status='available' where id=unit;
    raise exception 'Permitió liberar una cuenta en Soporte' using errcode='XX000';
  exception when raise_exception then null;
  end;
  begin
    delete from public.stock_items where id=unit;
    raise exception 'Permitió eliminar una cuenta en Soporte' using errcode='XX000';
  exception when raise_exception then null;
  end;
  perform public.ma2_support_add_replacement(report,1,'case-updated',replacement,'replacement-cipher');
  if not exists(select 1 from public.notification_log where id=replacement and status='active' and detail='replacement-cipher')
    or not exists(select 1 from public.notification_log where id=original_doc and status='active')
    or not exists(select 1 from public.stock_items where id=unit and status='provider_replacement'
      and related_order_id=purchase::text and expires_on=today+25 and password_cipher='original-cipher' and sale_price=70 and cost=25) then
    raise exception 'La reposición debe conservar la cuenta y venta originales';
  end if;
  perform public.ma2_update_stock_support(report,2,'case-solved','solved','Solucionada',null);
  if not exists(select 1 from public.stock_items where id=unit and status='assigned' and support_case_id is null) then
    raise exception 'La solución debe devolver la cuenta a su asignación original';
  end if;
  select updated_at into version from public.stock_items where id=unit;
  report := gen_random_uuid();
  perform public.ma2_create_stock_support(unit,version,report,'Segunda falla','case-cipher','snapshot-cipher');
  perform public.ma2_update_stock_support(report,1,'case-closed','failed','Sin servicio','revoked-cipher');
  if not exists(select 1 from public.stock_items where id=unit and status='expired' and renewal_status='Sin suscripción'
    and expires_on=today+25 and sale_price=70 and cost=25)
    or not exists(select 1 from public.ma2_customer_orders where id=purchase and expires_on<today and amount_cents=7000)
    or not exists(select 1 from public.notification_log where id=original_doc and status='revoked' and detail='revoked-cipher')
    or exists(select 1 from public.ma2_wallet_entries where client_id=client) then
    raise exception 'La baja debe cerrar el acceso conservando la venta y el saldo';
  end if;

  insert into public.ma2_recharge_config(id,settings,started_at,tested_signature)
    values(1,'{"enabled":true}',now()-interval '1 hour','fixture')
    on conflict (id) do update set settings=excluded.settings,started_at=excluded.started_at,tested_signature=excluded.tested_signature;
  insert into public.ma2_recharge_requests(id,client_id,reference,amount_cents,payable_cents,created_at,expires_at)
    values(recharge_request,client,'1883629',2500,2500,now()-interval '10 minutes',now()+interval '10 minutes');
  insert into public.ma2_recharge_events(id,source_key,received_at,amount_cents,reference,transfer_key,verified,config_signature,finance_direction)
    values(bank_event,'fixture-support',now(),2500,'1883629','fixture-support',true,'fixture','income');
  update public.ma2_ops_records set credit_mode='manual' where id=client;
  settled := public.ma2_recharge_settle(bank_event);
  if settled<>'review'
    or exists(select 1 from public.ma2_wallet_entries where client_id=client)
    or not exists(select 1 from public.ma2_recharge_events where id=bank_event and request_id=recharge_request) then
    raise exception 'El modo manual debe conservar el aviso sin acreditar el pago';
  end if;
  update public.ma2_ops_records set credit_mode='automatic' where id=client;
  if exists(select 1 from public.ma2_wallet_entries where client_id=client) then
    raise exception 'Cambiar el modo no debe generar movimientos';
  end if;
  settled := public.ma2_recharge_settle(bank_event);
  retried := public.ma2_recharge_settle(bank_event);
  if settled<>'credited' or retried<>'credited'
    or (select count(*) from public.ma2_wallet_entries where client_id=client and amount_cents=2500)<>1
    or has_function_privilege('anon','public.ma2_create_stock_support(uuid,timestamptz,uuid,text,text,text)','execute') then
    raise exception 'El depósito automático se debe acreditar una sola vez y el reporte debe ser privado';
  end if;
end $$;
rollback;
