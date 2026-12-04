begin;
do $$
declare
  stock uuid := gen_random_uuid();
  second_stock uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  income uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  version timestamptz;
  second_version timestamptz;
begin
  insert into public.stock_items(id,platform,account_type,stock_kind,username,password_cipher,status,
    client_name,client_whatsapp,delivered_on,expires_on,provider_expires_on,sale_price,cost)
  values(stock,'ViX de prueba','Completa','complete','vix-fixture@example.test','fixture','assigned',
    'Cliente anterior','520000000000',today-30,today-2,today,75,30),
    (second_stock,'ViX de prueba','Completa','complete','vix-fixture-2@example.test','fixture','assigned',
    'Cliente que renovó','520000000001',today-30,today-2,today+40,75,30);
  select updated_at into version from public.stock_items where id=stock;
  perform public.ma2_release_stock_unit(stock,null,version,null,null);
  if not exists(select 1 from public.stock_items where id=stock and status='available' and client_name=''
      and provider_expires_on=today and expires_on=today and delivered_on is null)
    or not exists(select 1 from public.ma2_released_stock_sales where stock_id=stock
      and expires_on=today-2 and sale_price=75 and cost=30)
  then raise exception 'Liberar no reutilizó la fecha de hoy o no conservó la venta'; end if;

  insert into public.ma2_finance_accounts(id,name,opening_cents) values(account,'Cuenta ficticia de renovaciones',0);
  insert into public.ma2_finance_moves(id,kind,account_id,amount_cents,occurred_on,category,reference)
    values(income,'income',account,7500,today,'Prueba','REFERENCIA-FICTICIA');
  select updated_at into second_version from public.stock_items where id=second_stock;
  perform public.ma2_renew_stock_with_payment(second_stock,second_version,today+30,income);
  perform public.ma2_renew_stock_with_payment(second_stock,second_version,today+30,income);

  if not exists(select 1 from public.stock_items where id=second_stock and status='assigned'
      and client_name='Cliente que renovó' and expires_on=today+30 and provider_expires_on=today+40 and sale_price=75)
    or not exists(select 1 from public.ma2_finance_moves where id=income and amount_cents=7500
      and occurred_on=today and account_id=account and source_key like 'stock-renewal:%')
    or (select count(*) from public.ma2_finance_moves where account_id=account)<>1
    or (select count(*) from public.stock_history where stock_id=second_stock and action='pago de renovación')<>1
  then raise exception 'Renovó cambió la asignación o duplicó el pago'; end if;

  select updated_at into version from public.stock_items where id=second_stock;
  begin
    perform public.ma2_renew_stock_with_payment(second_stock,version,today+60,income);
    raise exception 'Se reutilizó el ingreso' using errcode='XX000';
  exception when raise_exception then null; end;
  perform public.ma2_review_stock(second_stock,null,version,'verified_invalid',null,null,null);
  if not exists(select 1 from public.stock_items where id=second_stock and status='expired'
      and renewal_status='Sin suscripción' and expires_on=today+30 and client_name='Cliente que renovó')
    or (select count(*) from public.ma2_finance_moves where account_id=account)<>1
    or has_function_privilege('anon','public.ma2_renew_stock_with_payment(uuid,timestamptz,date,uuid)','execute')
  then raise exception 'Sin suscripción perdió historia, alteró Finanzas o abrió un permiso'; end if;
end $$;
rollback;
