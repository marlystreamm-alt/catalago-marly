-- One pending activation per existing MA² contact. Only the server sees the digest.
-- Like sessions, these short-lived capabilities do not belong in business backups.
create table public.ma2_customer_invitations (
  client_id uuid primary key references public.ma2_ops_records(id) on delete cascade,
  client_version integer not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);
alter table public.ma2_customer_invitations enable row level security;
revoke all on public.ma2_customer_invitations from public, anon, authenticated;
grant select, insert, update, delete on public.ma2_customer_invitations to service_role;

-- Both writes lock the contact first. The server validates the encrypted shop and
-- destination number at this version before invoking either transaction.
create function public.ma2_issue_customer_invite(p_client uuid,p_version integer,p_digest text)
returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare
  deadline timestamptz;
begin
  perform 1 from public.ma2_ops_records where id=p_client and version=p_version
    and module='clients' and status='active' and archived_at is null for update;
  if not found or exists(select 1 from public.ma2_customer_accounts where client_id=p_client) then
    raise exception 'Contacto no disponible para invitación';
  end if;
  deadline := clock_timestamp()+interval '24 hours';
  insert into public.ma2_customer_invitations(client_id,client_version,token_hash,expires_at)
    values(p_client,p_version,p_digest,deadline)
    on conflict (client_id) do update set client_version=excluded.client_version,
      token_hash=excluded.token_hash, expires_at=excluded.expires_at;
  return deadline;
end;
$$;

create function public.ma2_accept_customer_invite(
  p_client uuid,p_version integer,p_digest text,p_email text,p_hash text,p_salt text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  account_id uuid;
  mail text := lower(trim(p_email));
begin
  perform 1 from public.ma2_ops_records where id=p_client and version=p_version
    and module='clients' and status='active' and archived_at is null for update;
  if not found then raise exception 'Invitación no disponible'; end if;
  perform 1 from public.ma2_customer_invitations where client_id=p_client
    and client_version=p_version and token_hash=p_digest for update;
  if not found then raise exception 'Invitación no disponible'; end if;
  delete from public.ma2_customer_invitations where client_id=p_client
    and token_hash=p_digest and expires_at>clock_timestamp();
  if not found then raise exception 'Invitación no disponible'; end if;
  -- The unique contact and per-shop email constraints arbitrate concurrent sign-ups.
  -- A collision rolls back consumption too. Never take over an existing access.
  if exists(select 1 from public.ma2_customer_accounts
    where client_id=p_client or (business_id is null and lower(email)=mail)) then
    raise exception using errcode='23505', message='Acceso ya registrado';
  end if;
  insert into public.ma2_customer_accounts
    (client_id,business_id,email,password_hash,salt,must_change,active,price_tier)
    select id,null,mail,p_hash,p_salt,false,true,price_tier
    from public.ma2_ops_records where id=p_client
    returning id into strict account_id;
  return account_id;
end;
$$;
revoke execute on function public.ma2_issue_customer_invite(uuid,integer,text),
  public.ma2_accept_customer_invite(uuid,integer,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.ma2_issue_customer_invite(uuid,integer,text),
  public.ma2_accept_customer_invite(uuid,integer,text,text,text,text)
  to service_role;
