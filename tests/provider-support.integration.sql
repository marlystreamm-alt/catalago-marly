begin;
do $$
declare
  original uuid:=gen_random_uuid();
  replacement uuid:=gen_random_uuid();
  short_stock uuid:=gen_random_uuid();
  later_stock uuid:=gen_random_uuid();
  provider_short uuid:=gen_random_uuid();
  report uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid();
  doc uuid:=gen_random_uuid();
  expense uuid:=gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  version timestamptz;
begin
  insert into public.stock_items(id,platform,stock_kind,duration_months,account_type,username,password_cipher,
    client_name,client_whatsapp,related_order_id,expires_on,status,starts_on_sale,sale_price,cost)
    values(original,'ViX','complete',1,'Completa','original@example.test','cipher','Cliente ficticio','520000000001','',today+20,'assigned',false,70,25),
      (replacement,'ViX','complete',1,'Completa','replacement@example.test','cipher','','','',today+30,'available',false,70,25),
      (short_stock,'ViX','complete',1,'Completa','short@example.test','cipher','','','',today,'available',false,70,25);
  insert into public.stock_items(id,platform,stock_kind,duration_months,account_type,username,password_cipher,
    status,expires_on,provider_expires_on,starts_on_sale)
    values (provider_short,'ViX','complete',1,'Completa','tiny@example.test','cipher','available',today+30,today+18,false);
  update public.stock_items set expires_on=today+20 where id=original returning updated_at into version;
  perform public.ma2_create_stock_support(original,version,report,'ViX · Completa','case','snapshot');
  if (select count(*) from public.ma2_support_replacement_options(report))<>1
    or not exists(select 1 from public.ma2_support_replacement_options(report) where id=replacement) then
    raise exception 'El selector debe ofrecer solo stock compatible con vigencia suficiente.';
  end if;
  insert into public.stock_items(id,platform,stock_kind,duration_months,account_type,username,password_cipher,
    status,expires_on,provider_expires_on,starts_on_sale)
    values (later_stock,'ViX','complete',1,'Completa','later@example.test','cipher','available',today+50,today+40,false);
  if (select array_agg(id order by ordinality) from public.ma2_support_replacement_options(report) with ordinality)
      is distinct from array[replacement,later_stock] then
    raise exception 'Debe sugerir primero la cuenta con menor vigencia suficiente.';
  end if;
  select updated_at into version from public.stock_items where id=replacement;
  begin
    perform public.ma2_support_use_stock(report,1,'case',doc,'protected',replacement,version-interval '1 second');
    raise exception 'Aceptó una versión obsoleta' using errcode='XX000';
  exception when raise_exception then null; end;
  perform public.ma2_support_use_stock(report,1,'updated',doc,'protected',replacement,version);
  if not exists(select 1 from public.stock_items where id=replacement and status='assigned' and client_name='Cliente ficticio'
      and expires_on=today+20 and sale_price=0 and delivered_on is null and protected_delivery_id=doc)
    or not exists(select 1 from public.stock_items where id=original and status='provider_replacement' and expires_on=today+20 and sale_price=70)
    or not exists(select 1 from public.notification_log where id=doc and channel='protected_delivery')
    or exists(select 1 from public.ma2_wallet_entries) then
    raise exception 'Una reposición debe asignarse sin alterar la venta ni crear cobros.';
  end if;

  select updated_at into version from public.stock_items where id=later_stock;
  begin
    perform public.ma2_support_use_stock(report,1,'stale',gen_random_uuid(),'protected',later_stock,version);
    raise exception 'Un doble toque consumió otra cuenta' using errcode='XX000';
  exception when raise_exception then null; end;
  if not exists(select 1 from public.stock_items where id=later_stock and status='available') then
    raise exception 'Se consumió más de un reemplazo.';
  end if;

  insert into public.ma2_ops_records(id,module,title,payload_cipher) values(supplier,'providers','Proveedor ficticio','saldo existente');
  perform public.ma2_provider_credit_post(supplier,1,'saldo con abono',report,'credit','abono',report,2,'caso con abono');
  perform public.ma2_provider_credit_post(supplier,1,'intento duplicado',report,'credit','otro',report,2,'caso duplicado');
  perform public.ma2_provider_credit_post(supplier,2,'saldo tras consumo',expense,'consumption','consumo',null,null,null);
  if (select count(*) from public.notification_log where channel='provider_credit:'||supplier::text)<>2
    or not exists(select 1 from public.ma2_ops_records where id=supplier and ma2_ops_records.version=3 and payload_cipher='saldo tras consumo')
    or not exists(select 1 from public.ma2_ops_records where id=report and ma2_ops_records.version=3 and payload_cipher='caso con abono')
    or has_function_privilege('anon','public.ma2_support_replacement_options(uuid)','execute') then
    raise exception 'El crédito de garantía debe contabilizarse una sola vez y quedar protegido.';
  end if;
end $$;
rollback;
