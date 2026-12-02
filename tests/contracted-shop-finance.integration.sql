begin;
do $$
declare
  shop_a uuid := gen_random_uuid();
  shop_b uuid := gen_random_uuid();
  first_account uuid := gen_random_uuid();
  second_account uuid := gen_random_uuid();
  other_account uuid := gen_random_uuid();
  cut_id uuid := gen_random_uuid();
  ledger_day date := current_date;
  blocked boolean := false;
begin
  insert into public.menu_businesses(id,name,slug) values
    (shop_a,'Tienda fiscal A','finance-' || shop_a::text),
    (shop_b,'Tienda fiscal B','finance-' || shop_b::text);
  if exists(select 1 from public.menu_businesses where id in (shop_a,shop_b)
      and (appearance <> '{"palette":"perla"}'::jsonb or whatsapp <> '')) then
    raise exception 'Un negocio nuevo heredó la identidad de otra tienda';
  end if;

  insert into public.martgor_shop_finance_accounts(business_id,id,name,opening_cents) values
    (shop_a,first_account,'Caja',1000),
    (shop_a,second_account,'Banco',0),
    (shop_b,other_account,'Caja',18000);
  insert into public.martgor_shop_finance_moves(
    business_id,id,kind,account_id,to_account_id,amount_cents,occurred_on,category,voided_at
  ) values
    (shop_a,gen_random_uuid(),'income',first_account,null,250,ledger_day,'Venta',null),
    (shop_a,gen_random_uuid(),'expense',first_account,null,125,ledger_day,'Gasto',null),
    (shop_a,gen_random_uuid(),'transfer',first_account,second_account,300,ledger_day,'Transferencia',null),
    (shop_a,gen_random_uuid(),'expense',first_account,null,450,ledger_day,'Anulado',now()),
    (shop_b,gen_random_uuid(),'income',other_account,null,21000,ledger_day,'Otra tienda',null);
  begin
    insert into public.martgor_shop_finance_moves(
      business_id,id,kind,account_id,to_account_id,amount_cents,occurred_on,category
    ) values (shop_a,gen_random_uuid(),'transfer',first_account,other_account,2,ledger_day,'Inválida');
  exception when foreign_key_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'Se permitió una transferencia entre tiendas'; end if;

  perform public.martgor_shop_finance_cut(shop_a,cut_id,first_account,ledger_day,820);
  perform public.martgor_shop_finance_cut(shop_a,cut_id,first_account,ledger_day,0);
  if not exists(select 1 from public.martgor_shop_finance_cuts
    where business_id=shop_a and id=cut_id and expected_cents=825 and counted_cents=820) then
    raise exception 'El corte no coincide o el reintento modificó el original';
  end if;
  perform public.martgor_shop_finance_cut(shop_a,gen_random_uuid(),other_account,ledger_day,0);
  if (select count(*) from public.martgor_shop_finance_cuts where business_id=shop_a) <> 1 then
    raise exception 'Se guardó un corte de otra tienda';
  end if;

  insert into public.martgor_shop_finance_debts(business_id,id,kind,name,amount_cents)
  values (shop_a,gen_random_uuid(),'payable','Prueba',100);
  if exists(select 1 from public.martgor_shop_finance_debts where business_id=shop_b) then
    raise exception 'Se compartió un pendiente de pago';
  end if;
  if has_table_privilege('anon','public.martgor_shop_finance_moves','SELECT')
    or has_table_privilege('authenticated','public.martgor_shop_finance_accounts','SELECT')
    or has_function_privilege('authenticated','public.martgor_shop_finance_cut(uuid,uuid,uuid,date,bigint)','EXECUTE') then
    raise exception 'Permisos públicos inesperados';
  end if;
end
$$;
rollback;
select 'Aislamiento, transferencias, cortes idempotentes, pendientes y permisos verificados.' as verification;
