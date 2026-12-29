create table ma2_stock_registration.package_edit_gate(
  tx bigint not null,stock_id uuid not null,primary key(tx,stock_id)
);
alter table ma2_stock_registration.package_edit_gate enable row level security;
revoke all on ma2_stock_registration.package_edit_gate from public,anon,authenticated,service_role;
create or replace function public.ma2_stock_sync_access_claims()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare keys text[];
begin
 if TG_OP='UPDATE' then
   if old.account_type='Paquete' and
      (new.account_type is distinct from old.account_type or new.platform is distinct from old.platform
       or new.business_id is distinct from old.business_id) then
     raise exception 'El paquete debe conservar su identidad.';
   end if;
   if old.account_type='Paquete' and
      (new.password_cipher is distinct from old.password_cipher or new.package_access_hashes is distinct from old.package_access_hashes
       or new.username is distinct from old.username) and not exists(
         select 1 from ma2_stock_registration.package_edit_gate where tx=txid_current() and stock_id=old.id) then
     raise exception 'Utiliza las acciones del paquete para modificar sus accesos.';
   end if;
   if old.business_id is not distinct from new.business_id and public.ma2_stock_access_keys(old)=public.ma2_stock_access_keys(new) then return new; end if;
   delete from ma2_stock_registration.access_claims where stock_id=old.id;
 end if;
 keys:=public.ma2_stock_access_keys(new);
 insert into ma2_stock_registration.access_claims(scope,access_hash,stock_id)
   select coalesce(new.business_id::text,'main'),h,new.id from unnest(keys) h order by h;
 return new;
exception when unique_violation then
 raise exception using errcode='23505',message='Este acceso ya está registrado en la tienda.';
end $$;
alter table public.ma2_pair_warranty alter column pair_number drop not null;
create function public.ma2_native_package_access(p_id uuid,p_version timestamptz,p_action text,p_service text,
 p_user text,p_cipher text,p_keys text[],p_cents integer,p_order text,p_previous text,p_next text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare s public.stock_items;
begin
 select * into strict s from public.stock_items where id=p_id and business_id is null and account_type='Paquete' for update;
 if s.updated_at is distinct from p_version or s.parent_stock_id is not null or cardinality(p_keys)<>cardinality(s.package_access_hashes)
 or length(p_user)=0 or length(p_cipher)=0 or length(p_service)=0 or p_cents<0 then raise exception 'Paquete desactualizado';end if;
 if p_action='edit' then
  if s.status<>'available' or s.delivered_on is not null or nullif(s.related_order_id,'') is not null or p_cents<>0 then raise exception 'Paquete no disponible';end if;
 elsif p_action='warranty' then
  if s.status not in('assigned','provider_replacement') or s.expires_on is null or s.expires_on<(now() at time zone 'America/Monterrey')::date
     or nullif(s.related_order_id,'') is null or length(p_next)=0 then raise exception 'Garantía no disponible';end if;
  if s.protected_delivery_id is null then
   update public.ma2_ops_records set payload_cipher=p_next,version=version+1,updated_at=clock_timestamp()
    where id=s.related_order_id::uuid and module='requests' and status='completed' and archived_at is null and payload_cipher=p_order and p_previous='';
  else
   if s.protected_delivery_id::text<>s.related_order_id then raise exception 'Entrega no identificada';end if;
   perform id from public.ma2_ops_records where id=s.related_order_id::uuid and module='requests' and status='completed' and archived_at is null and payload_cipher=p_order for update;
   if not found then raise exception 'Pedido desactualizado';end if;
   update public.notification_log set detail=p_next where id=s.protected_delivery_id and channel='protected_delivery'
    and kind='delivery' and delivery_business_id is null and status in('active','suspended') and detail=p_previous and length(p_previous)>0;
  end if;
  if not found then raise exception 'Entrega desactualizada';end if;
 else raise exception 'Acción inválida';end if;
 insert into ma2_stock_registration.package_edit_gate values(txid_current(),p_id);
 update public.stock_items set username=p_user,password_cipher=p_cipher,package_access_hashes=p_keys,updated_at=clock_timestamp()
  where id=p_id and business_id is null and updated_at=p_version;
 if not found then raise exception 'Paquete desactualizado';end if;
 delete from ma2_stock_registration.package_edit_gate where tx=txid_current() and stock_id=p_id;
 if p_action='warranty' then
  insert into public.ma2_pair_warranty(service,pair_number,stock_id,order_ref,previous_revision,extra_cents)
   values(p_service,null,p_id,s.related_order_id,p_version,p_cents);
 end if;
 insert into public.stock_history(stock_id,business_id,action,detail) values(p_id,null,
  case when p_action='warranty' then 'Garantía' else 'Edición de paquete' end,
  p_service||case when p_action='warranty' then ' · Reemplazo sin cambio de vigencia · Costo adicional centavos '||p_cents else ' · Acceso actualizado' end);
 return true;
end $$;
revoke all on function public.ma2_native_package_access(uuid,timestamptz,text,text,text,text,text[],integer,text,text,text) from public,anon,authenticated;
grant execute on function public.ma2_native_package_access(uuid,timestamptz,text,text,text,text,text[],integer,text,text,text) to service_role;
