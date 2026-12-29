-- Local proposal only; require backup, authorization and actual branch compatibility before production.
-- Does not alter the existing Disney/ViX pairing migration or source rows.
begin;
lock table public.stock_items in share row exclusive mode;
alter table public.stock_items add column package_access_hashes text[] not null default '{}';
create schema ma2_stock_registration;
revoke all on schema ma2_stock_registration from public,anon,authenticated;
create table ma2_stock_registration.access_claims (
 scope text not null, access_hash text not null, stock_id uuid not null references public.stock_items(id) on delete cascade,
 primary key(scope,access_hash)
);
alter table ma2_stock_registration.access_claims enable row level security;
revoke all on ma2_stock_registration.access_claims from public,anon,authenticated;

create index ma2_stock_access_claims_stock on ma2_stock_registration.access_claims(stock_id);
create function public.ma2_stock_access_hash(p_platform text,p_username text,p_profile text default null)
returns text language sql immutable security invoker set search_path=pg_catalog as $$
 select encode(sha256(convert_to(lower(btrim(regexp_replace(p_platform,'[[:space:]]+',' ','g'))) ||
 chr(31) || lower(btrim(regexp_replace(p_username,'^[[:space:]]+|[[:space:]]+$','','g'))) ||
 case when p_profile is null then '' else chr(31)||lower(btrim(regexp_replace(p_profile,'^[[:space:]]+|[[:space:]]+$','','g'))) end,'UTF8')),'hex')
$$;
create function public.ma2_stock_access_keys(s public.stock_items)
returns text[] language plpgsql immutable security invoker set search_path=public,pg_catalog as $$
begin
 if s.account_type='Paquete' then
   if cardinality(s.package_access_hashes) not between 2 and 10
      or exists(select 1 from unnest(s.package_access_hashes) h where h is null or h !~ '^[0-9a-f]{64}$')
      or cardinality(s.package_access_hashes)<>(select count(distinct h) from unnest(s.package_access_hashes) h) then
     raise exception 'El paquete necesita claves de registro válidas';
   end if;
   return s.package_access_hashes;
 end if;
 if cardinality(s.package_access_hashes)<>0 then raise exception 'Solo los paquetes pueden registrar componentes'; end if;
 if trim(s.username)='' then return '{}'; end if;
 return array[public.ma2_stock_access_hash(s.platform,s.username,
   case when s.stock_kind='profile' then coalesce(nullif(s.profile_name,''),s.profile_pin,'') else null end)];
end $$;
create function public.ma2_stock_sync_access_claims()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare keys text[];
begin
 if TG_OP='UPDATE' then
   -- The return version must not flatten the encrypted components of existing packages.
   if old.account_type='Paquete' and
      (new.account_type is distinct from old.account_type or new.password_cipher is distinct from old.password_cipher
       or new.package_access_hashes is distinct from old.package_access_hashes or new.platform is distinct from old.platform
       or new.username is distinct from old.username or new.business_id is distinct from old.business_id) then
     raise exception 'El paquete debe conservar sus accesos cifrados; utiliza la versión compatible.';
   end if;
   if old.business_id is not distinct from new.business_id
      and public.ma2_stock_access_keys(old)=public.ma2_stock_access_keys(new) then return new; end if;
   delete from ma2_stock_registration.access_claims where stock_id=old.id;
 end if;
 keys:=public.ma2_stock_access_keys(new);
 insert into ma2_stock_registration.access_claims(scope,access_hash,stock_id)
   select coalesce(new.business_id::text,'main'),h,new.id from unnest(keys) h order by h;
 return new;
exception when unique_violation then
 raise exception using errcode='23505',message='Este acceso ya está registrado en la tienda.';
end $$;
insert into ma2_stock_registration.access_claims(scope,access_hash,stock_id)
 select coalesce(s.business_id::text,'main'),h,s.id from public.stock_items s
 cross join lateral unnest(public.ma2_stock_access_keys(s)) h;
-- Old undo snapshots predate the new column; allow their standard individual rows.
-- A legacy package without component identities must still fail closed.
create function ma2_stock_registration.normalize_legacy_snapshot()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.package_access_hashes is null and new.account_type is distinct from 'Paquete' then
   new.package_access_hashes:='{}';
 end if;
 return new;
end $$;
revoke execute on function ma2_stock_registration.normalize_legacy_snapshot() from public,anon,authenticated;
create trigger ma2_stock_normalize_legacy_snapshot before insert on public.stock_items
 for each row execute function ma2_stock_registration.normalize_legacy_snapshot();
create trigger ma2_stock_access_claim_guard after insert or update on public.stock_items
 for each row execute function public.ma2_stock_sync_access_claims();


revoke execute on function public.ma2_stock_access_hash(text,text,text),public.ma2_stock_access_keys(public.stock_items),public.ma2_stock_sync_access_claims() from public,anon,authenticated;
grant execute on function public.ma2_stock_access_hash(text,text,text),public.ma2_stock_access_keys(public.stock_items) to service_role;
-- Read-only projection for the existing confirmed pairs; no credentials or synthetic rows.
-- This historical one-store table need not exist in fresh development installations.
create function public.ma2_stock_confirmed_pair_refs()
returns table(numero smallint,tanda smallint,disney uuid,vix uuid,pending boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if to_regclass('ma2_pares_261226.pares') is null then return; end if;
 if exists(select 1 from ma2_pares_261226.pares p
   left join public.stock_items d on d.id=p.disney
   left join public.stock_items v on v.id=p.vix
   where p.pedido is null and (d.id is null or v.id is null or d.business_id is not null or v.business_id is not null)) then
   raise exception 'Requiere conciliación de las parejas; no se listan accesos parciales';
 end if;
 return query select p.numero,p.tanda,p.disney,p.vix,p.pedido is null
 from ma2_pares_261226.pares p
 join public.stock_items d on d.id=p.disney and d.business_id is null
 join public.stock_items v on v.id=p.vix and v.business_id is null
 where p.pedido is null
 order by p.numero;
end $$;
revoke all on function public.ma2_stock_confirmed_pair_refs() from public,anon,authenticated;
grant execute on function public.ma2_stock_confirmed_pair_refs() to service_role;
notify pgrst,'reload schema';
commit;
