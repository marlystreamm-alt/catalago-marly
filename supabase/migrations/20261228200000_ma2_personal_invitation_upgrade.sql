-- Extend the already verified invitation procedure to replace only an active,
-- unverified generated main-store address, preserving the customer/account IDs.
-- No existing business row is rewritten by this migration.
alter table public.ma2_customer_invitations add column legacy_account_id uuid;
alter table public.ma2_customer_invitations add column legacy_email text;
alter table public.ma2_customer_invitations add constraint ma2_invite_legacy_pair
  check ((legacy_account_id is null) = (legacy_email is null));

create or replace function public.ma2_issue_customer_invite(p_client uuid,p_version integer,p_digest text)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare
  deadline timestamptz;
  old_account public.ma2_customer_accounts;
begin
  perform 1 from public.ma2_ops_records where id=p_client and version=p_version
    and module='clients' and status='active' and archived_at is null for update;
  if not found then raise exception 'Contacto no disponible para invitación'; end if;
  select * into old_account from public.ma2_customer_accounts where client_id=p_client for update;
  if found and (
    old_account.business_id is not null or not old_account.active or old_account.access_mode<>'normal' or
    old_account.email_verified_at is not null or old_account.identity_user_id is not null or
    old_account.email !~* '^(luna|nube|sol|rosa|cielo|menta|mar|flor|rio|lago|perla|brisa|olivo|arena|coral|miel)[0-9]{3}@martgor[.]shop$'
  ) then raise exception 'Contacto no disponible para invitación'; end if;
  deadline:=clock_timestamp()+interval '24 hours';
  insert into public.ma2_customer_invitations(client_id,client_version,token_hash,expires_at,legacy_account_id,legacy_email)
  values(p_client,p_version,p_digest,deadline,old_account.id,old_account.email)
  on conflict(client_id) do update set client_version=excluded.client_version,
    token_hash=excluded.token_hash,expires_at=excluded.expires_at,legacy_account_id=excluded.legacy_account_id,legacy_email=excluded.legacy_email;
  -- A renewed invitation must never retain an earlier approval challenge.
  delete from public.ma2_activation_requests where client_id=p_client;
  return deadline;
end;
$$;

create or replace function public.ma2_accept_customer_invite(p_client uuid,p_version integer,p_digest text,p_email text,p_hash text,p_salt text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  account_id uuid;
  mail text:=lower(trim(p_email));
  invite public.ma2_customer_invitations;
begin
  perform 1 from public.ma2_ops_records where id=p_client and version=p_version
    and module='clients' and status='active' and archived_at is null for update;
  if not found then raise exception 'Invitación no disponible'; end if;
  select * into strict invite from public.ma2_customer_invitations where client_id=p_client and client_version=p_version
    and token_hash=p_digest and expires_at>clock_timestamp() for update;
  if mail='' or mail ~* '^(cyberdoc[0-9]+|(luna|nube|sol|rosa|cielo|menta|mar|flor|rio|lago|perla|brisa|olivo|arena|coral|miel)[0-9]{3})@martgor[.]shop$'
    then raise exception 'Correo reservado'; end if;
  if exists(select 1 from public.ma2_customer_accounts where business_id is null and lower(email)=mail)
    then raise exception using errcode='23505',message='Acceso ya registrado'; end if;
  if invite.legacy_account_id is null then
    if exists(select 1 from public.ma2_customer_accounts where client_id=p_client)
      then raise exception using errcode='23505',message='Acceso ya registrado'; end if;
    insert into public.ma2_customer_accounts(client_id,business_id,email,password_hash,salt,must_change,active,price_tier)
      select id,null,mail,p_hash,p_salt,false,true,price_tier from public.ma2_ops_records where id=p_client returning id into strict account_id;
  else
    -- Compare-and-set the exact previously issued managed access. Email-change
    -- trigger invalidates its sessions; confirmation subsequently proves email.
    update public.ma2_customer_accounts set email=mail,password_hash=p_hash,salt=p_salt,must_change=false
      where id=invite.legacy_account_id and client_id=p_client and business_id is null and active
        and access_mode='normal' and email_verified_at is null and identity_user_id is null
        and email=invite.legacy_email and email ~* '^(luna|nube|sol|rosa|cielo|menta|mar|flor|rio|lago|perla|brisa|olivo|arena|coral|miel)[0-9]{3}@martgor[.]shop$'
      returning id into account_id;
    if account_id is null then raise exception 'Acceso anterior cambió'; end if;
  end if;
  delete from public.ma2_customer_invitations where client_id=p_client and token_hash=p_digest;
  if not found then raise exception 'Invitación no disponible'; end if;
  return account_id;
end;
$$;
-- Existing grants and verification RPC remain unchanged.
