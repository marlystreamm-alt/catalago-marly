-- Verify the real migrations, under the actual service-role privilege model.
do $$
declare r text; t text; f text;
begin
 foreach r in array array['anon','authenticated'] loop
  foreach t in array array['ma2_customer_invitations','ma2_activation_requests'] loop
   if has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'unexpected table privilege: % %',r,t; end if;
  end loop;
  foreach f in array array['ma2_issue_customer_invite(uuid,integer,text)','ma2_accept_customer_invite(uuid,integer,text,text,text,text)','ma2_confirm_activation(uuid,text,uuid,text,text)'] loop
   if has_function_privilege(r,'public.'||f,'execute') then raise exception 'unexpected RPC privilege: % %',r,f; end if;
  end loop;
 end loop;
 foreach t in array array['ma2_customer_invitations','ma2_activation_requests'] loop
  if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'RLS missing: %',t; end if;
 end loop;
end $$;
select 'PASS migration grants and RLS' as verification;
set role service_role;
do $$
declare
 target uuid:='00000000-0000-4000-8000-000000000002';
 other_client uuid:='00000000-0000-4000-8000-000000000003';
 existing uuid:='00000000-0000-4000-8000-000000000001';
 inactive uuid:='00000000-0000-4000-8000-000000000004';
 collision uuid:='00000000-0000-4000-8000-000000000005';
 changed uuid:='00000000-0000-4000-8000-000000000006';
 req uuid:=gen_random_uuid(); req_other uuid:=gen_random_uuid(); req_collision uuid:=gen_random_uuid(); req_changed uuid:=gen_random_uuid();
 sid uuid:=gen_random_uuid(); deadline timestamptz; account uuid; rejected boolean;
begin
 if (select count(*) from public.ma2_ops_records)<>6 then raise exception 'precondition contacts'; end if;
 if (select count(*) from public.ma2_customer_sessions where account_id='00000000-0000-4000-8000-000000000101')<>1 then raise exception 'existing session lost'; end if;
 deadline:=public.ma2_issue_customer_invite(target,1,repeat('a',64));
 if deadline<clock_timestamp()+interval '23 hours 59 minutes' or deadline>clock_timestamp()+interval '24 hours' then raise exception 'wrong expiry'; end if;
 perform public.ma2_issue_customer_invite(other_client,1,repeat('b',64));
 rejected:=false;
 begin perform public.ma2_accept_customer_invite(other_client,1,repeat('a',64),'forged@example.invalid',repeat('a',64),repeat('a',32)); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'wrong client accepted'; end if;
 rejected:=false;
 begin perform public.ma2_issue_customer_invite(existing,1,repeat('d',64)); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'existing account could be re-claimed'; end if;
 rejected:=false;
 begin perform public.ma2_issue_customer_invite(inactive,1,repeat('d',64)); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'inactive contact accepted'; end if;
 insert into public.ma2_activation_requests(client_id,token_hash,request_id,email)
 values(target,repeat('a',64),req,'owner@example.invalid'),(other_client,repeat('b',64),req_other,'other@example.invalid');
 rejected:=false;
 begin perform public.ma2_confirm_activation(req,'other@example.invalid',sid,repeat('c',64),repeat('c',32)); exception when no_data_found then rejected:=true; end;
 if not rejected then raise exception 'wrong mailbox accepted'; end if;
 update public.ma2_customer_invitations set expires_at=clock_timestamp()-interval '1 second' where client_id=other_client;
 rejected:=false;
 begin perform public.ma2_confirm_activation(req_other,'other@example.invalid',sid,repeat('c',64),repeat('c',32)); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'expired token accepted'; end if;
 account:=public.ma2_confirm_activation(req,'owner@example.invalid',sid,repeat('c',64),repeat('c',32));
 if not exists(select 1 from public.ma2_customer_accounts where id=account and client_id=target and email='owner@example.invalid' and email_verified_at is not null and price_tier='reseller') then raise exception 'wrong contact, verification, or tier'; end if;
 if exists(select 1 from public.ma2_customer_invitations where client_id=target) or exists(select 1 from public.ma2_activation_requests where client_id=target) then raise exception 'token not consumed'; end if;
 rejected:=false;
 begin perform public.ma2_confirm_activation(req,'owner@example.invalid',sid,repeat('c',64),repeat('c',32)); exception when no_data_found then rejected:=true; end;
 if not rejected then raise exception 'replay accepted'; end if;
 perform public.ma2_issue_customer_invite(collision,1,repeat('e',64));
 insert into public.ma2_activation_requests(client_id,token_hash,request_id,email) values(collision,repeat('e',64),req_collision,'existing@example.invalid');
 rejected:=false;
 begin perform public.ma2_confirm_activation(req_collision,'existing@example.invalid',gen_random_uuid(),repeat('d',64),repeat('d',32)); exception when unique_violation then rejected:=true; end;
 if not rejected or not exists(select 1 from public.ma2_customer_invitations where client_id=collision) or exists(select 1 from public.ma2_customer_accounts where client_id=collision) then raise exception 'collision transaction not atomic'; end if;
 update public.ma2_activation_requests set email='new@example.invalid' where client_id=collision;
 rejected:=false;
 begin perform public.ma2_confirm_activation(req_collision,'new@example.invalid',sid,repeat('d',64),repeat('d',32)); exception when unique_violation then rejected:=true; end;
 if not rejected or not exists(select 1 from public.ma2_customer_invitations where client_id=collision) or exists(select 1 from public.ma2_customer_accounts where client_id=collision) then raise exception 'OTP session reuse not atomic'; end if;
 perform public.ma2_issue_customer_invite(changed,1,repeat('f',64));
 insert into public.ma2_activation_requests(client_id,token_hash,request_id,email) values(changed,repeat('f',64),req_changed,'version@example.invalid');
 update public.ma2_ops_records set version=2 where id=changed;
 rejected:=false;
 begin perform public.ma2_confirm_activation(req_changed,'version@example.invalid',gen_random_uuid(),repeat('d',64),repeat('d',32)); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'changed contact accepted'; end if;
 if (select count(*) from public.ma2_ops_records)<>6 or (select count(*) from public.ma2_customer_accounts)<>2 then raise exception 'extra or lost contact/account'; end if;
 if (select sum(amount_cents) from public.ma2_wallet_entries where client_id=target)<>7000 then raise exception 'wallet changed'; end if;
 if (select count(*) from public.ma2_customer_orders where client_id=target)<>1 then raise exception 'history lost'; end if;
 if not exists(select 1 from public.ma2_customer_accounts where client_id=existing and email='existing@example.invalid' and password_hash=repeat('a',64)) then raise exception 'existing account overwritten'; end if;
end $$;
reset role;
select 'PASS 24h, single consumption, no wrong record/mailbox, stale version, expired token, existing access and collision, OTP replay, previous contact/history/wallet preserved' as verification;
