begin;
alter table public.ma2_customer_accounts add column email_verified_at timestamptz;
create function public.ma2_email_changed() returns trigger language plpgsql set search_path='' as $$
begin
 if new.email is distinct from old.email then
   new.email_verified_at:=null;
   new.identity_user_id:=null;
   delete from public.ma2_customer_sessions where account_id=old.id;
 end if;
 return new;
end $$;
create trigger email_changed before update of email on public.ma2_customer_accounts
for each row execute function public.ma2_email_changed();
create function public.ma2_email_proven() returns trigger language plpgsql set search_path='' as $$
begin
 update public.ma2_customer_accounts set email_verified_at=clock_timestamp()
 where id=new.account_id and business_id is null;
 return new;
end $$;
create trigger email_proven after insert on public.ma2_customer_identity_uses
for each row execute function public.ma2_email_proven();

-- Ephemeral challenges are excluded from all business snapshots.
create table public.ma2_activation_requests(
 client_id uuid primary key references public.ma2_customer_invitations(client_id) on delete cascade,
 token_hash text not null, request_id uuid unique not null, email text not null,
 expires_at timestamptz not null default (now()+interval '15 minutes')
);
alter table public.ma2_activation_requests enable row level security;
revoke all on public.ma2_activation_requests from public,anon,authenticated;
grant select,insert,update,delete on public.ma2_activation_requests to service_role;
create function public.ma2_confirm_activation(p_request uuid,p_email text,p_session uuid,p_hash text,p_salt text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 r public.ma2_activation_requests;
 v integer;
 a uuid;
begin
 select * into strict r from public.ma2_activation_requests where request_id=p_request and email=p_email;
 perform 1 from public.ma2_ops_records where id=r.client_id for update;
 select client_version into strict v from public.ma2_customer_invitations
 where client_id=r.client_id and token_hash=r.token_hash for update;
 perform 1 from public.ma2_activation_requests where client_id=r.client_id and request_id=p_request
   and token_hash=r.token_hash and email=p_email and expires_at>clock_timestamp() for update;
 if not found or p_session is null then raise exception 'Expired verification';end if;
 a:=public.ma2_accept_customer_invite(r.client_id,v,r.token_hash,p_email,p_hash,p_salt);
 insert into public.ma2_customer_identity_uses(session_id,purpose,account_id) values(p_session,'reset',a);
 return a;
end $$;
revoke all on function public.ma2_confirm_activation(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.ma2_confirm_activation(uuid,text,uuid,text,text) to service_role;
commit;
