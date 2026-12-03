begin;
do $$
declare
  account uuid := gen_random_uuid();
  fixture_client uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
  version timestamptz;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
  values(fixture_client,'clients','Fixture','active','fixture');
  insert into public.stock_items(id,platform,account_type,stock_kind,username,password_cipher,status,
    client_name,client_whatsapp,delivered_on,expires_on,provider_expires_on,renewal_status,sale_price,cost)
  values(account,'ViX anual','Completa','complete','fixture@example.test','fixture','expired',
    'Fixture','520000000000',today-365,today-1,today-1,'Sin suscripción',75,30)
  returning updated_at into version;

  begin
    perform public.ma2_release_renewed_stock_unit(account,version,today,null);
    raise exception 'Accepted an expired renewal' using errcode='XX000';
  exception when raise_exception then null; end;
  if not exists(select 1 from public.stock_items where id=account and status='expired' and provider_expires_on=today-1)
    then raise exception 'Non-renewed account changed'; end if;

  perform public.ma2_release_renewed_stock_unit(account,version,today+365,null);
  if not exists(select 1 from public.stock_items where id=account and status='available' and client_whatsapp=''
       and expires_on=today+365 and provider_expires_on=today+365 and delivered_on is null)
    then raise exception 'Release did not restore sellable stock'; end if;
  if (select count(*) from public.ma2_released_stock_sales where stock_id=account and expires_on=today-1
      and sale_price=75 and cost=30 and delivered_on=today-365) <> 1
    then raise exception 'Original sale was not archived exactly once'; end if;
  begin
    perform public.ma2_release_renewed_stock_unit(account,version,today+365,null);
    raise exception 'Accepted a stale retry' using errcode='XX000';
  exception when raise_exception then null; end;
  if (select count(*) from public.ma2_released_stock_sales where stock_id=account) <> 1
    or exists(select 1 from public.ma2_wallet_entries w where w.client_id=fixture_client)
    or has_function_privilege('anon','public.ma2_release_renewed_stock_unit(uuid,timestamptz,date,text)','execute')
  then raise exception 'Release duplicated history, changed balance or opened an anonymous permission'; end if;
end $$;
rollback;
