alter table public.ma2_customer_accounts add column activation_pending boolean not null default false;

create or replace function public.ma2_customer_reset_verified(p_email text,p_session uuid,p_hash text,p_salt text) returns boolean
language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.ma2_customer_accounts;
begin
  if p_email ~* '^cyberdoc[0-9]+@martgor\.shop$' or p_hash !~ '^[a-f0-9]{64}$' or p_salt !~ '^[a-f0-9]{32}$' then return false; end if;
  select c.* into a from public.ma2_customer_accounts c join public.ma2_ops_records r on r.id=c.client_id where c.email=p_email and c.business_id is null and c.active and c.access_mode='normal' and r.status='active' and r.module='clients' and r.archived_at is null for update of c;
  if not found then return false;end if;
  insert into public.ma2_customer_identity_uses(session_id,purpose,account_id) values(p_session,'reset',a.id) on conflict do nothing;
  if not found then return false;end if;
  update public.ma2_customer_accounts set password_hash=p_hash,salt=p_salt,must_change=false,activation_pending=false where id=a.id;
  delete from public.ma2_customer_sessions where account_id=a.id;
  return true;
end; $$;

create function public.ma2_customer_activate_email(
  p_client uuid, p_version integer, p_email text, p_session uuid,
  p_hash text, p_salt text, p_name text, p_payload text
) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare client_row public.ma2_ops_records; account_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ma2-identity:'||p_email,0));
  if exists(select 1 from public.ma2_customer_identity_uses where session_id=p_session and purpose='reset')
     or exists(select 1 from public.ma2_customer_accounts where business_id is null and email=p_email) then
    return null;
  end if;
  if p_version is null then
    insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
      values(p_client,'clients',p_name,'active',p_payload) returning * into client_row;
  else
    select * into client_row from public.ma2_ops_records
      where id=p_client and version=p_version and module='clients'
        and status='active' and archived_at is null for update;
    if not found then return null; end if;
  end if;
  insert into public.ma2_customer_accounts(client_id,email,password_hash,salt,price_tier)
    values(client_row.id,p_email,p_hash,p_salt,coalesce(client_row.price_tier,'retail'))
    returning id into account_id;
  insert into public.ma2_customer_identity_uses(session_id,purpose,account_id)
    values(p_session,'reset',account_id);
  return account_id;
end; $$;
revoke all on function public.ma2_customer_activate_email(uuid,integer,text,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.ma2_customer_activate_email(uuid,integer,text,uuid,text,text,text,text) to service_role;
notify pgrst,'reload schema';
