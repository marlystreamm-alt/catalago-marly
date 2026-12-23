begin;
set local role service_role;
do $$
declare
 c uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); proof uuid:=gen_random_uuid();
 a uuid; d text:=repeat('e',64); h text:=repeat('b',64); s text:=repeat('c',32);
begin
 insert into public.ma2_ops_records(id,module,title,status,payload_cipher) values(c,'clients','Prueba','active','dummy');
 perform public.ma2_issue_customer_invite(c,1,d);
 insert into public.ma2_activation_requests(client_id,token_hash,request_id,email)
 values(c,d,req,'own@example.test');
 begin
   perform public.ma2_confirm_activation(req,'other@example.test',proof,h,s);
   raise exception 'wrong mailbox accepted';
 exception when no_data_found then null;end;
 update public.ma2_activation_requests set expires_at=now()-interval '1 second' where client_id=c;
 begin
   perform public.ma2_confirm_activation(req,'own@example.test',proof,h,s);
   raise exception using errcode='XX000',message='expired challenge accepted';
 exception when raise_exception then null;end;
 if exists(select 1 from public.ma2_customer_accounts where client_id=c) then raise exception 'premature access';end if;
 update public.ma2_activation_requests set expires_at=now()+interval '5 minutes' where client_id=c;
 a:=public.ma2_confirm_activation(req,'own@example.test',proof,h,s);
 if not exists(select 1 from public.ma2_customer_accounts where id=a and email_verified_at is not null) then raise exception 'missing verification';end if;
 begin
   perform public.ma2_confirm_activation(req,'own@example.test',proof,h,s);
   raise exception 'replay accepted';
 exception when no_data_found then null;end;
 update public.ma2_customer_accounts set email='changed@example.test' where id=a;
 if exists(select 1 from public.ma2_customer_accounts where id=a and email_verified_at is not null) then raise exception 'stale email proof';end if;
end $$;
rollback;
