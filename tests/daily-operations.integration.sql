begin;
do $$
declare
  today date := (now() at time zone 'America/Monterrey')::date;
  client uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  unit uuid := gen_random_uuid();
  stale uuid := gen_random_uuid();
  sale uuid := gen_random_uuid();
  failed_sale uuid := gen_random_uuid();
  renew_receipt uuid := gen_random_uuid();
  report uuid := gen_random_uuid();
  refund uuid := gen_random_uuid();
  rooted uuid := gen_random_uuid();
  assigned_profile uuid := gen_random_uuid();
  free_profile uuid := gen_random_uuid();
  shared_incident uuid := gen_random_uuid();
  reactivation_expense uuid := gen_random_uuid();
  v timestamptz;
  saved_v timestamptz;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher) values
    (client,'clients','Cliente ficticio','active','cipher');
  insert into public.ma2_finance_accounts(id,name) values(account,'Cuenta de prueba');
  insert into public.stock_items(id,platform,account_type,username,password_cipher,cost,provider_expires_on) values
    (unit,'Synthetic operation A','Completa','daily@example.test','cipher',40,today+40),
    (stale,'Synthetic operation B','Completa','old@example.test','cipher',25,today-1);
  select updated_at into v from public.stock_items where id=stale;
  perform public.ma2_stock_still_working(stale,v);
  if not exists(select 1 from public.stock_items where id=stale and provider_verified_on=today and
      provider_expires_on=today-1 and cost=25 and status='available') then
    raise exception 'Validation changed the paid term, original cost or stock state';
  end if;
  if exists(select 1 from public.ma2_stock_available_counts() where platform='Synthetic operation B') then
    raise exception 'Overdue provider stock counted as commercially available';
  end if;
  select updated_at into v from public.stock_items where id=unit;
  begin
    perform public.ma2_manual_delivery_with_receipt(failed_sale,client,1,unit,v,'Cliente ficticio','528440000000',
      10000,today+22,'Synthetic operation A','cipher','cipher',gen_random_uuid(),null);
    raise exception using errcode='XX000', message='Invalid receipt was accepted';
  exception when foreign_key_violation then null; end;
  if exists(select 1 from public.ma2_ops_records where id=failed_sale)
    or (select status from public.stock_items where id=unit)<>'available' then
    raise exception 'Failed receipt did not roll back the sale';
  end if;
  perform public.ma2_manual_delivery_with_receipt(sale,client,1,unit,v,'Cliente ficticio','528440000000',
    10000,today+22,'Synthetic operation A','cipher','cipher',account,null,2);
  perform public.ma2_manual_delivery_with_receipt(sale,client,1,unit,v,'Cliente ficticio','528440000000',
    10000,today+22,'Synthetic operation A','cipher','cipher',account,null,2);
  if (select count(*) from public.ma2_finance_moves where sale_payment_for=sale and amount_cents=10000 and kind='income')<>1
    or not exists(select 1 from public.stock_items where id=unit and status='assigned' and expires_on=today+22 and customer_duration_months=2)
    or exists(select 1 from public.ma2_stock_available_counts() where platform='Synthetic operation A') then
    raise exception 'Sale, stock or ledger mismatch';
  end if;
  select updated_at into saved_v from public.stock_items where id=unit;
  perform public.ma2_renew_stock_record_payment(unit,saved_v,today+50,renew_receipt,account,12000,today-1);
  perform public.ma2_renew_stock_record_payment(unit,saved_v,today+50,renew_receipt,account,12000,today-1);
  if (select count(*) from public.ma2_finance_moves where id=renew_receipt and occurred_on=today-1 and amount_cents=12000)<>1
    or not exists(select 1 from public.stock_items where id=unit and expires_on=today+50 and sale_price=100) then
    raise exception 'Renewal changed original sale or did not book the real date';
  end if;
  select updated_at into v from public.stock_items where id=unit;
  perform public.ma2_create_stock_support(unit,v,report,'Prueba','cipher','snapshot');
  perform public.ma2_support_customer_refund(report,1,client,2000,refund,'refunded','revoked');
  perform public.ma2_support_customer_refund(report,1,client,2000,refund,'refunded','revoked');
  if (select count(*) from public.ma2_wallet_entries where request_id=refund and amount_cents=2000 and kind='refund')<>1
    or exists(select 1 from public.ma2_finance_moves where id=refund)
    or not exists(select 1 from public.ma2_ops_records where id=report and status='resolved') then
    raise exception 'Customer refund mixed ledgers, duplicated or kept the case pending';
  end if;
  select updated_at into v from public.stock_items where id=unit;
  perform public.ma2_reactivate_stored_stock(unit,v,'new@example.test','new-cipher','Synthetic provider',
    1,today,today+30,'','','',reactivation_expense,5000,account,null);
  if not exists(select 1 from public.stock_items where id=unit and status='available' and cost=40 and
      expires_on is null and provider_expires_on=today+30 and client_name='' and username='new@example.test')
    or not exists(select 1 from public.ma2_released_stock_sales where stock_id=unit and
      expires_on=today+50 and stock_snapshot->>'username'='daily@example.test' and stock_snapshot->>'password_cipher'='cipher')
    or not exists(select 1 from public.ma2_finance_moves where id=reactivation_expense and kind='expense' and amount_cents=5000) then
    raise exception 'Reactivation lost historical terms, credentials or accounting';
  end if;
  insert into public.stock_items(id,platform,account_type,username,password_cipher,status)
    values(rooted,'Synthetic shared','split_parent','root@example.test','root-cipher','expired');
  insert into public.stock_items(id,platform,account_type,username,password_cipher,parent_stock_id,stock_kind,status,delivered_on,expires_on)
    values(assigned_profile,'Synthetic shared','Perfil','root@example.test','root-cipher',rooted,'profile','assigned',today-1,today+12),
          (free_profile,'Synthetic shared','Perfil','root@example.test','root-cipher',rooted,'profile','available',null,null);
  select updated_at into v from public.stock_items where id=assigned_profile;
  perform public.ma2_create_stock_support(assigned_profile,v,shared_incident,'Prueba','cipher','snapshot');
  perform public.ma2_support_family_hold(shared_incident,true);
  if not exists(select 1 from public.stock_items where id=free_profile and status='review' and family_hold_case_id=shared_incident)
    or not exists(select 1 from public.stock_items where id=assigned_profile and delivered_on=today-1 and expires_on=today+12) then
    raise exception 'Family hold changed existing delivery or failed to hold free stock';
  end if;
  perform public.ma2_support_family_hold(shared_incident,false);
  if not exists(select 1 from public.stock_items where id=free_profile and status='available' and family_hold_case_id is null) then
    raise exception 'Family hold did not lift';
  end if;
end $$;
rollback;
