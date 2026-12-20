-- Run with the MA² migrations in an isolated PostgreSQL database.
begin;
do $$
declare
  who text;
begin
  foreach who in array array['anon','authenticated'] loop
    if has_table_privilege(who,'public.ma2_customer_invitations','select,insert,update,delete')
       or has_function_privilege(who,'public.ma2_issue_customer_invite(uuid,integer,text)','execute')
       or has_function_privilege(who,'public.ma2_accept_customer_invite(uuid,integer,text,text,text,text)','execute') then
      raise exception 'Unexpected client-side invitation permission';
    end if;
  end loop;
end;
$$;

set local role service_role;
do $$
declare
  customer uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  stock uuid := gen_random_uuid();
  sale uuid := gen_random_uuid();
  created uuid;
  original_reference text;
  expiry timestamptz;
  old_digest text := repeat('a',64);
  fresh text := repeat('b',64);
  mail text := 'TEST-'||customer||'@example.test';
  h text := repeat('7',64);
  s text := repeat('6',32);
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher,price_tier)
    values(customer,'clients','Invitación de prueba','active','cipher','reseller')
    returning client_reference into original_reference;
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
    values(other,'clients','Otra ficha de prueba','active','cipher');
  insert into public.ma2_wallet_entries(client_id,amount_cents,kind,note,request_id)
    values(customer,5250,'recharge','Prueba de saldo',gen_random_uuid());
  insert into public.stock_items(id,platform,account_type,username,password_cipher,cost,provider_expires_on)
    values(stock,'Compra de prueba','Completa','demo@example.test','cipher',40,current_date+40);
  insert into public.ma2_customer_orders(id,client_id,stock_id,amount_cents,title,detail,expires_on)
    values(sale,customer,stock,8500,'Pedido anterior','{}',current_date+20);

  expiry := public.ma2_issue_customer_invite(customer,1,old_digest);
  if abs(extract(epoch from (expiry-clock_timestamp()))-86400)>5 then
    raise exception 'Expected a 24-hour invitation';
  end if;
  perform public.ma2_issue_customer_invite(customer,1,fresh);
  begin
    perform public.ma2_accept_customer_invite(customer,1,old_digest,mail,h,s);
    raise exception using errcode='XX000',message='Replaced invitation was accepted';
  exception when raise_exception then null; end;
  begin
    perform public.ma2_accept_customer_invite(other,1,fresh,mail,h,s);
    raise exception using errcode='XX000',message='Wrong contact was accepted';
  exception when raise_exception then null; end;
  delete from public.ma2_customer_invitations where client_id=customer;
  begin
    perform public.ma2_accept_customer_invite(customer,1,fresh,mail,h,s);
    raise exception using errcode='XX000',message='Cancelled invitation was accepted';
  exception when raise_exception then null; end;
  perform public.ma2_issue_customer_invite(customer,1,fresh);
  update public.ma2_customer_invitations set expires_at=clock_timestamp()-interval '1 second' where client_id=customer;
  begin
    perform public.ma2_accept_customer_invite(customer,1,fresh,mail,h,s);
    raise exception using errcode='XX000',message='Expired invitation was accepted';
  exception when raise_exception then null; end;
  perform public.ma2_issue_customer_invite(customer,1,fresh);
  update public.ma2_ops_records set version=2 where id=customer;
  begin
    perform public.ma2_accept_customer_invite(customer,1,fresh,mail,h,s);
    raise exception using errcode='XX000',message='Modified contact was accepted';
  exception when raise_exception then null; end;
  begin
    perform public.ma2_issue_customer_invite(customer,1,old_digest);
    raise exception using errcode='XX000',message='Stale contact version was accepted';
  exception when raise_exception then null; end;

  perform public.ma2_issue_customer_invite(customer,2,fresh);
  created := public.ma2_accept_customer_invite(customer,2,fresh,' '||mail||' ',h,s);
  if not exists (
    select 1 from public.ma2_customer_accounts a
    join public.ma2_ops_records c on c.id=a.client_id
    join public.ma2_wallet_entries w on w.client_id=c.id
    join public.ma2_customer_orders o on o.client_id=c.id
    where a.id=created and a.client_id=customer and a.business_id is null and a.email=lower(mail)
      and a.active and not a.must_change and a.price_tier='reseller'
      and c.client_reference=original_reference and c.version=2
      and o.id=sale and o.amount_cents=8500 and w.amount_cents=5250
  ) or exists (select 1 from public.ma2_customer_invitations where client_id=customer) then
    raise exception 'Contact, access, balance or past order was not preserved';
  end if;
  begin
    perform public.ma2_accept_customer_invite(customer,2,fresh,mail,h,s);
    raise exception using errcode='XX000',message='Invitation was accepted twice';
  exception when raise_exception then null; end;
  begin
    perform public.ma2_issue_customer_invite(customer,2,old_digest);
    raise exception using errcode='XX000',message='Existing access would be replaced';
  exception when raise_exception then null; end;
  perform public.ma2_issue_customer_invite(other,1,old_digest);
  begin
    perform public.ma2_accept_customer_invite(other,1,old_digest,lower(mail),h,s);
    raise exception using errcode='XX000',message='Duplicate email accepted';
  exception when unique_violation then null; end;
  perform public.ma2_accept_customer_invite(other,1,old_digest,'other-'||mail,h,s);
  if (select count(*) from public.ma2_customer_accounts where client_id in (customer,other))<>2 then
    raise exception 'Retry with another email failed';
  end if;

  insert into public.ma2_ops_records(id,module,title,status,payload_cipher,archived_at)
    values(gen_random_uuid(),'clients','Ficha archivada','active','cipher',now()) returning id into other;
  begin
    perform public.ma2_issue_customer_invite(other,1,old_digest);
    raise exception using errcode='XX000',message='Archived contact was accepted';
  exception when raise_exception then null; end;
end;
$$;
rollback;
