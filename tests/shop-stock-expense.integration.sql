begin;
do $$
declare
  shop_a uuid := gen_random_uuid();
  shop_b uuid := gen_random_uuid();
  account_a uuid := gen_random_uuid();
  account_b uuid := gen_random_uuid();
  stock_a uuid := gen_random_uuid();
  stock_b uuid := gen_random_uuid();
  stock_c uuid := gen_random_uuid();
  stock_zero uuid := gen_random_uuid();
  legacy uuid := gen_random_uuid();
  result uuid;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  insert into public.menu_businesses(id, slug, name)
    values(shop_a,'qa-'||shop_a,'QA inventario A'),(shop_b,'qa-'||shop_b,'QA inventario B');
  insert into public.martgor_shop_finance_accounts(business_id,id,name)
    values(shop_a,account_a,'Caja A'),(shop_b,account_b,'Caja B');
  insert into public.stock_items(id,business_id,platform,cost,acquired_on)
    values(stock_a,shop_a,'Prueba A',18.30,today-1),
      (stock_b,shop_b,'Prueba B',18.30,today-1),
      (stock_c,shop_a,'Prueba C',26.00,today-1),
      (stock_zero,shop_a,'Prueba sin costo',0,today-1);
  result:=public.martgor_reconcile_shop_stock_expense(shop_a,stock_a,account_a,1830,today,'Pago-fixture-01');
  if result is distinct from public.martgor_reconcile_shop_stock_expense(shop_a,stock_a,account_a,1830,today,'Pago-fixture-01')
     or (select count(*) from public.martgor_shop_finance_moves where business_id=shop_a)<>1 then
     raise exception 'El reintento duplicó el egreso.';
  end if;

  insert into public.martgor_shop_finance_moves(business_id,id,kind,account_id,amount_cents,occurred_on,category,reference)
    values(shop_a,legacy,'expense',account_a,2600,today,'Movimiento anterior','Pago-fixture-02');
  if public.martgor_reconcile_shop_stock_expense(shop_a,stock_c,account_a,2600,today,'pago-fixture-02') is distinct from legacy
     or not exists(select 1 from public.martgor_shop_finance_moves where id=legacy and amount_cents=2600 and category='Movimiento anterior')
     or (select count(*) from public.martgor_shop_finance_moves where business_id=shop_a)<>2 then
     raise exception 'El movimiento previo no se vinculó sin cambiar su importe.';
  end if;
  begin
    perform public.martgor_reconcile_shop_stock_expense(shop_a,stock_b,account_a,1830,today,'Cruce-fixture');
    raise exception 'Se aceptó stock de otra tienda.' using errcode='XX000';
  exception when raise_exception then null; end;
  begin
    perform public.martgor_reconcile_shop_stock_expense(shop_b,stock_b,account_a,1830,today,'Cruce-fixture');
    raise exception 'Se aceptó la cuenta de otra tienda.' using errcode='XX000';
  exception when raise_exception then null; end;
  begin
    perform public.martgor_reconcile_shop_stock_expense(shop_a,stock_zero,account_a,100,today,'Cero-fixture');
    raise exception 'Se aceptó generar un egreso por stock sin costo.' using errcode='XX000';
  exception when raise_exception then null; end;
  if has_function_privilege('anon','public.martgor_reconcile_shop_stock_expense(uuid,uuid,uuid,bigint,date,text)','execute')
     or has_function_privilege('authenticated','public.martgor_reconcile_shop_stock_expense(uuid,uuid,uuid,bigint,date,text)','execute') then
    raise exception 'La conciliación debe ser exclusiva del servidor.';
  end if;
end $$;
rollback;
