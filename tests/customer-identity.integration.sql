begin;
do $$
declare c uuid:=gen_random_uuid(); a uuid; sid uuid:=gen_random_uuid(); subject_id uuid:=gen_random_uuid(); google_sid uuid:=gen_random_uuid(); email text:=c::text||'@example.invalid'; cyber_email text:='cyberdoc999999999@martgor.shop'; cyber_client uuid:=gen_random_uuid(); result uuid;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher) values(c,'clients','Identity recovery fixture','active','fixture'),(cyber_client,'clients','Cyberdoc fixture','active','fixture');
  insert into public.ma2_customer_accounts(client_id,email,password_hash,salt) values(c,email,repeat('a',64),repeat('a',32)) returning id into a;
  insert into public.ma2_customer_accounts(client_id,email,password_hash,salt,access_mode) values(cyber_client,cyber_email,repeat('a',64),repeat('a',32),'cyberdoc');
  insert into public.ma2_customer_sessions(token_hash,account_id,expires_at) values(gen_random_uuid()::text,a,now()+interval '1 day');
  if not public.ma2_customer_reset_verified(email,sid,repeat('b',64),repeat('b',32)) then raise exception 'valid recovery rejected';end if;
  if public.ma2_customer_reset_verified(email,sid,repeat('c',64),repeat('c',32)) then raise exception 'replayed recovery accepted';end if;
  if exists(select 1 from public.ma2_customer_sessions where account_id=a) then raise exception 'old session not removed';end if;
  if public.ma2_customer_reset_verified(cyber_email,gen_random_uuid(),repeat('b',64),repeat('b',32)) then raise exception 'Cyberdoc recovery not excluded';end if;
  if public.ma2_customer_google_verified(email,subject_id,google_sid,null,null,'','','') is not null then raise exception 'unlinked account accepted without password proof';end if;
  result:=public.ma2_customer_google_verified(email,subject_id,google_sid,repeat('b',64),null,'','','');
  if result is distinct from a then raise exception 'existing account failed to link';end if;
  if public.ma2_customer_google_verified(email,subject_id,google_sid,null,null,'','','') is not null then raise exception 'replayed Google session accepted';end if;
  if public.ma2_customer_google_verified(email,gen_random_uuid(),gen_random_uuid(),null,null,'','','') is not null then raise exception 'different identity accepted';end if;
  if public.ma2_customer_google_verified(email,subject_id,gen_random_uuid(),null,null,'','','') is distinct from a then raise exception 'linked identity could not enter';end if;
  if public.ma2_customer_google_verified(cyber_email,subject_id,gen_random_uuid(),repeat('a',64),null,'','','') is not null then raise exception 'Cyberdoc Google login accepted';end if;
  if has_function_privilege('anon','public.ma2_customer_reset_verified(text,uuid,text,text)','execute') or has_function_privilege('authenticated','public.ma2_customer_google_verified(text,uuid,uuid,text,text,text,text,text)','execute') then raise exception 'private identity functions exposed';end if;
end; $$;
do $$
declare
  contact_id uuid := gen_random_uuid();
  verified_session uuid := gen_random_uuid();
  pending_session uuid := gen_random_uuid();
  linked_account uuid;
  new_account uuid;
  pending_account uuid;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher,price_tier)
    values(contact_id,'clients','Existing reseller','active','fixture','reseller');
  linked_account := public.ma2_customer_activate_email(contact_id,1,'retained@example.invalid',verified_session,repeat('a',64),repeat('a',32),'Ignored name',null);
  if not exists(select 1 from public.ma2_customer_accounts where id=linked_account and client_id=contact_id and price_tier='reseller' and not activation_pending) then
    raise exception 'activation did not reuse the existing client and tariff';
  end if;
  if public.ma2_customer_activate_email(null,null,'other@example.invalid',verified_session,repeat('a',64),repeat('a',32),'Duplicate proof','fixture') is not null then
    raise exception 'replayed activation accepted';
  end if;
  new_account := public.ma2_customer_activate_email(gen_random_uuid(),null,'new@example.invalid',gen_random_uuid(),repeat('a',64),repeat('a',32),'New client','fixture');
  if new_account is null then raise exception 'new client activation failed'; end if;
  insert into public.ma2_ops_records(module,title,status,payload_cipher)
    values('clients','Pending admin approval fixture','active','fixture') returning id into contact_id;
  insert into public.ma2_customer_accounts(client_id,email,password_hash,salt,must_change,activation_pending)
    values(contact_id,'pending@example.invalid',repeat('a',64),repeat('a',32),true,true) returning id into pending_account;
  if not public.ma2_customer_reset_verified('pending@example.invalid',pending_session,repeat('b',64),repeat('b',32)) then
    raise exception 'administrative activation link was rejected';
  end if;
  if not exists(select 1 from public.ma2_customer_accounts where id=pending_account and client_id=contact_id and not activation_pending and not must_change) then
    raise exception 'administratively approved contact did not activate';
  end if;
  if has_function_privilege('anon','public.ma2_customer_activate_email(uuid,integer,text,uuid,text,text,text,text)','execute')
     or has_function_privilege('authenticated','public.ma2_customer_activate_email(uuid,integer,text,uuid,text,text,text,text)','execute') then
    raise exception 'email activation function exposed';
  end if;
end; $$;
rollback;
select 'Single-use recovery, session revocation, Google linking, Cyberdoc exclusion and activation verified' as verification;
