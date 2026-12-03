begin;
do $$
declare
  shop_a uuid := gen_random_uuid();
  shop_b uuid := gen_random_uuid();
  account_a uuid := gen_random_uuid();
  account_b uuid := gen_random_uuid();
  product uuid := gen_random_uuid();
  product_b uuid := gen_random_uuid();
  shift_a uuid := gen_random_uuid();
  request_id uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  cart jsonb;
begin
  insert into public.menu_businesses(id, name, slug, active, expires_on, features)
    values (shop_a, 'Shop A', 'fixture-a', true, today+5, '{"finance":true}'),
           (shop_b, 'Shop B', 'fixture-b', true, today+2, '{"finance":true}');
  insert into public.martgor_shop_finance_accounts(business_id,id,name)
    values (shop_a,account_a,'Caja A'), (shop_b,account_b,'Caja B');
  begin
    insert into public.ma2_pos_registers(business_id,cash_account_id) values (shop_a,account_b);
    raise exception 'cross-store account accepted';
  exception when foreign_key_violation then null;
  end;
  insert into public.ma2_pos_registers(business_id,cash_account_id)
    values (shop_a,account_a),(shop_b,account_b);
  insert into public.ma2_pos_products(id,business_id,name,price_cents,stock)
    values (product,shop_a,'Product A',1500,4),(product_b,shop_b,'Product B',1500,4);
  insert into public.ma2_pos_shifts(id,business_id,opening_cents) values (shift_a,shop_a,0);
  begin
    perform public.ma2_pos_checkout(shop_a,shift_a,request_id,'cash',
      jsonb_build_array(jsonb_build_object('id',product_b,'quantity',1,'price_cents',1500)));
    raise exception 'cross-store product accepted' using errcode='XX000';
  exception when raise_exception then null;
  end;
  cart := jsonb_build_array(jsonb_build_object('id',product,'quantity',2,'price_cents',1500));
  perform public.ma2_pos_checkout(shop_a,shift_a,request_id,'cash',cart);
  perform public.ma2_pos_checkout(shop_a,shift_a,request_id,'cash',cart);
  if (select stock from public.ma2_pos_products where id=product) <> 2
    or (select count(*) from public.martgor_shop_finance_moves where id=request_id) <> 1
    or not exists(select 1 from public.martgor_shop_finance_moves where id=request_id and business_id=shop_a and account_id=account_a and amount_cents=3000)
  then raise exception 'checkout isolation or retry failed'; end if;

  begin
    update public.martgor_shop_finance_moves set voided_at=now() where business_id=shop_a and id=request_id;
    raise exception 'Caja move was voided independently' using errcode='XX000';
  exception when raise_exception then null;
  end;

  perform public.martgor_record_shop_expiry_notices();
  perform public.martgor_record_shop_expiry_notices();
  update public.menu_businesses set expires_on=today+1 where id=shop_b;
  perform public.martgor_record_shop_expiry_notices();
  perform public.martgor_record_shop_expiry_notices();
  if (select count(*) from public.martgor_shop_expiry_notices where business_id=shop_a and days_before=5) <> 1
    or (select array_agg(days_before order by days_before) from public.martgor_shop_expiry_notices where business_id=shop_b) is distinct from array[1,2]
  then raise exception 'expiry thresholds or deduplication failed'; end if;
  if has_table_privilege('anon','public.martgor_shop_expiry_notices','select')
    or has_function_privilege('authenticated','public.ma2_pos_checkout(uuid,uuid,uuid,text,jsonb)','execute')
  then raise exception 'private shop operation exposed'; end if;
end;
$$;
rollback;
