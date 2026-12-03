begin;
do $$
declare
  shop_a uuid := gen_random_uuid();
  shop_b uuid := gen_random_uuid();
  legacy_shop uuid := gen_random_uuid();
  legacy_account uuid := gen_random_uuid();
  new_shop uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  bank uuid := gen_random_uuid();
  clean_move uuid := gen_random_uuid();
  debit_move uuid := gen_random_uuid();
  target date := '2026-11-30';
  moves_before int;
begin
  insert into public.menu_businesses(id,name,slug,active,features) values
    (shop_a,'Tienda de prueba A','qa-finance-' || shop_a::text,true,'{"finance":true}'),
    (shop_b,'Tienda de prueba B','qa-finance-' || shop_b::text,true,'{"finance":false}'),
    (legacy_shop,'Tienda anterior','qa-finance-' || legacy_shop::text,true,'{}');
  insert into public.menu_businesses(id,name,slug,active)
    values (new_shop,'Tienda nueva','qa-finance-' || new_shop::text,true);
  if (select features->>'finance' from public.menu_businesses where id=new_shop) <> 'false' then
    raise exception 'Una tienda nueva recibió Finanzas sin habilitar';
  end if;
  insert into public.martgor_shop_finance_accounts(business_id,id,name,opening_cents,created_at) values
    (shop_a,a,'Caja',2000,'2026-11-01T12:00Z'),
    (shop_b,b,'Caja',9000,'2026-11-01T12:00Z'),
    (legacy_shop,legacy_account,'Caja',0,'2026-11-01T12:00Z');
  insert into public.martgor_finance_automation_settings(scope_key,enabled,run_at) values
    (shop_a::text,true,'07:15'),(shop_b::text,true,'07:15'),(legacy_shop::text,true,'07:15'),('main',true,'07:15');
  insert into public.martgor_shop_finance_moves(business_id,id,account_id,kind,amount_cents,occurred_on,category)
  values (shop_a,gen_random_uuid(),a,'income',800,target,'Venta'),
         (shop_a,gen_random_uuid(),a,'expense',300,target,'Gasto'),
         (shop_b,gen_random_uuid(),b,'income',1000,target,'Otra tienda');
  insert into public.ma2_finance_accounts(id,name,opening_cents,created_at)
  values (bank,'Banco ficticio',1000,'2026-11-01T12:00Z');
  insert into public.ma2_finance_moves(id,kind,account_id,amount_cents,occurred_on,category,reference)
  values (clean_move,'income',bank,500,target,'Depósito','IN-1'),
         (debit_move,'expense',bank,100,target,'Pago','OUT-1'),
         (gen_random_uuid(),'income',bank,125,target,'Depósito','AMB-1'),
         (gen_random_uuid(),'income',bank,125,target,'Depósito','AMB-1');
  insert into public.ma2_recharge_events(source_key,finance_key,finance_direction,verified,reference,amount_cents,received_at)
  values ('test-mail-1','qa-in','income',true,'IN-1',500,'2026-11-30T15:00Z'),
         ('test-mail-1copy','qa-in','income',true,'IN-1',500,'2026-11-30T16:00Z'),
         ('test-mail-2','qa-out','expense',false,'OUT-1',100,'2026-11-30T15:00Z'),
         ('test-mail-3','qa-amb','income',true,'AMB-1',125,'2026-11-30T15:00Z'),
         ('test-mail-4','qa-unposted','income',true,'NONE',90,'2026-11-30T15:00Z'),
         ('test-mail-5','qa-unverified','income',false,'NONE',100,'2026-11-30T15:00Z');
  select count(*) into moves_before from public.ma2_finance_moves where account_id=bank;
  if public.martgor_finance_generate_period_reports('2026-12-01T13:14Z')<>0 then
    raise exception 'Se generó un corte antes del horario';
  end if;
  perform public.martgor_finance_generate_period_reports('2026-12-01T13:15Z');
  if (select count(*) from public.martgor_finance_period_reports where scope_key=shop_a::text)<>3
     or exists(select 1 from public.martgor_finance_period_reports where scope_key=shop_b::text)
     or (select count(*) from public.martgor_finance_period_reports where scope_key=legacy_shop::text)<>3
     or not exists(select 1 from public.martgor_finance_period_reports where scope_key=shop_a::text
       and account_id=a and period='daily' and ends_on=target and expected_cents=2500 and income_cents=800
       and expense_cents=300 and not definitive and counted_cents is null and unresolved_notices=0) then
    raise exception 'Falló el aislamiento, los periodos o el corte provisional';
  end if;
  if not exists(select 1 from public.ma2_finance_moves where id=clean_move and source_key='bank-mail:income:qa-in')
     or not exists(select 1 from public.ma2_finance_moves where id=debit_move and source_key='bank-mail:expense:qa-out')
     or (select count(*) from public.ma2_finance_moves where account_id=bank)<>moves_before
     or exists(select 1 from public.ma2_finance_moves where reference='AMB-1' and source_key is not null)
     or not exists(select 1 from public.martgor_finance_period_reports where scope_key='main' and account_id=bank
       and period='daily' and unresolved_notices>=2 and not definitive) then
    raise exception 'Se ligó evidencia ambigua, se creó efectivo o faltó la excepción';
  end if;
  if public.martgor_finance_generate_period_reports('2026-12-01T13:30Z')<>0 then
    raise exception 'El mismo día se reprocesó el historial';
  end if;
  perform public.martgor_shop_finance_cut(shop_a,gen_random_uuid(),a,target,2500);
  perform public.martgor_finance_generate_period_reports('2026-12-02T13:15Z');
  if not exists(select 1 from public.martgor_finance_period_reports where scope_key=shop_a::text
     and period='daily' and ends_on=target and definitive and counted_cents=2500) then
    raise exception 'La evidencia del saldo no convirtió el corte en definitivo';
  end if;
  if has_table_privilege('authenticated','public.martgor_finance_period_reports','select') or
     has_function_privilege('anon','public.martgor_finance_generate_period_reports(timestamptz)','execute') then
    raise exception 'Permisos públicos inesperados';
  end if;
end
$$;
rollback;
select 'Horarios, aislamiento, evidencia, posibles duplicados, historial y cortes definitivos verificados.' as verification;
