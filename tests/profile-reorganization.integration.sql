begin;
do $$
declare
  root_a uuid := gen_random_uuid();
  root_b uuid := gen_random_uuid();
  source uuid := gen_random_uuid();
  target uuid := gen_random_uuid();
  customer uuid;
  sale uuid := gen_random_uuid();
  version_at timestamptz := now();
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  insert into public.stock_items(id,platform,stock_kind,account_type,status,username,password_cipher,updated_at,provider_expires_on)
  values(root_a,'QA Disney','complete','split_parent','expired','first','old-fixture',version_at,today+40),
    (root_b,'QA Disney','complete','split_parent','expired','second','new-fixture',version_at,today+45);
  insert into public.stock_items(id,platform,stock_kind,account_type,status,username,password_cipher,updated_at,
    parent_stock_id,client_name,related_order_id,expires_on,delivered_on,sale_price,profile_pin)
  values(source,'QA Disney','profile','Perfil','assigned','first','old-fixture',version_at,root_a,'Cliente QA',sale::text,today+14,today-5,90,'1111'),
    (target,'QA Disney','profile','Perfil','available','second','new-fixture',version_at,root_b,'','',today+45,null,0,'9999');
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
    values(gen_random_uuid(),'clients','QA perfil','active','fixture') returning id into customer;
  insert into public.ma2_customer_orders(id,client_id,title,amount_cents,expires_on,stock_id,detail)
  values(sale,customer,'QA perfil',9000,today+14,source,'{"username":"first","password_cipher":"old-fixture","profilePin":"1111","other":"kept"}');

  perform public.ma2_move_profile_assignment(source,version_at,target,version_at,null,null);
  if not exists(select 1 from public.stock_items where id=source and parent_stock_id=root_b and status='assigned'
    and client_name='Cliente QA' and related_order_id=sale::text and expires_on=today+14 and sale_price=90 and profile_pin='9999')
    or not exists(select 1 from public.stock_items where id=target and parent_stock_id=root_a and status='available'
      and username='first' and profile_pin='1111')
    or not exists(select 1 from public.ma2_customer_orders where id=sale and stock_id=source
      and detail->>'username'='second' and detail->>'other'='kept' and expires_on=today+14)
    or (select count(*) from public.stock_history where stock_id in (source,target))<>2
    or exists(select 1 from public.ma2_finance_moves) then
    raise exception 'Se perdió el folio, la vigencia, la credencial, el historial o el importe.';
  end if;
end;
$$;
rollback;
