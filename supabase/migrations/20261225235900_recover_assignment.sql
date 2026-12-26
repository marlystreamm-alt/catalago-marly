-- Only the main store. Archive and invalidate access in the same transaction.
alter table public.notification_log add column recovery_revision uuid;
create function public.ma2_cancel_assignment(p_id uuid,p_version timestamptz,p_document text,p_previous text,p_members jsonb default null,p_access_recovered boolean default false)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 s public.stock_items;
 parent public.stock_items;
 expiry date;
 v timestamptz;
 today date := (now() at time zone 'America/Monterrey')::date;
begin
 select * into strict s from public.stock_items where id=p_id and business_id is null for update;
 if p_version is null or s.updated_at is distinct from p_version or s.status not in ('assigned','expiring')
    or s.delivered_on is null or s.support_case_id is not null or s.family_hold_case_id is not null or s.account_type='split_parent'
    or coalesce(s.renewal_status,'') in ('No renovó','Sin suscripción','Baja anticipada','No renovó · Validar cuenta','Pendiente de recuperación')
    or exists(select 1 from public.stock_items where parent_stock_id=s.id)
    or nullif(trim(s.username),'') is null or nullif(s.password_cipher,'') is null then
   raise exception 'Asignación no recuperable. Actualiza el inventario.';
 end if;
 if s.parent_stock_id is not null then
   select * into strict parent from public.stock_items where id=s.parent_stock_id and business_id is null for share;
   if parent.family_hold_case_id is not null or parent.support_case_id is not null or parent.renewal_status in ('No renovó','Sin suscripción','Baja anticipada') then
     raise exception 'Comprueba la cuenta principal.';
   end if;
 end if;
 expiry:=least(s.provider_expires_on,parent.provider_expires_on);
 if expiry is null or expiry<today then raise exception 'Valida la vigencia del proveedor.'; end if;
 if exists(select 1 from public.cyberdocs_orders where stock_item_id=s.id and
   (id::text=s.related_order_id or notification_order_id::text=s.related_order_id)
   and protected_delivery_id is not null and protected_delivery_id is distinct from s.protected_delivery_id)
 then raise exception 'Revisa el acceso vinculado.'; end if;
 if s.protected_delivery_id is not null then
   perform 1 from public.notification_log where id=s.protected_delivery_id and channel='protected_delivery'
     and delivery_business_id is null and detail=p_previous for update;
   if not found or nullif(p_document,'') is null or p_document=p_previous
     or exists(select 1 from public.cyberdocs_orders where protected_delivery_id=s.protected_delivery_id
        and stock_item_id is distinct from s.id)
   then raise exception 'Acceso compartido o modificado.'; end if;
   perform 1 from public.stock_items where protected_delivery_id=s.protected_delivery_id order by id for update;
   if p_members is null then
     if exists(select 1 from public.stock_items where id<>s.id and protected_delivery_id=s.protected_delivery_id)
     then raise exception 'Acceso compartido.'; end if;
   else
     if jsonb_typeof(p_members)<>'object' or (select count(*) from jsonb_object_keys(p_members))<2
       or (select count(*) from jsonb_object_keys(p_members))<>(select count(*) from public.stock_items where protected_delivery_id=s.protected_delivery_id)
       or exists(select 1 from public.stock_items x where x.protected_delivery_id=s.protected_delivery_id
         and (x.business_id is not null or x.related_order_id is distinct from s.protected_delivery_id::text
          or x.client_name is distinct from s.client_name or x.client_whatsapp is distinct from s.client_whatsapp
          or x.updated_at is null or x.updated_at is distinct from (p_members->>x.id::text)::timestamptz))
     then raise exception 'Acceso compartido modificado.'; end if;
     update public.notification_log set detail=p_document where id=s.protected_delivery_id and status='active';
     if not found then raise exception 'Documento inactivo.'; end if;
     p_document:=null; -- never revoke the shared token
   end if;
   update public.notification_log set recovery_revision=gen_random_uuid() where id=s.protected_delivery_id;
 elsif p_previous is not null or p_members is not null or p_document is not null then
   raise exception 'La entrega cambió.';
 end if;
 perform public.ma2_review_stock(s.id,null,p_version,'early_cancel',null,p_document,'Cancelación de asignación');
 select updated_at into strict v from public.stock_items where id=s.id and status='expired';
 if s.stock_kind='profile' and s.platform ~* '^paramount' then
   if p_access_recovered is not true then raise exception 'Confirma la recuperación de Paramount.'; end if;
   if public.ma2_release_paramount_profile(s.id,v,expiry,p_document,p_access_recovered) is distinct from 'available'
   then raise exception 'No se pudo recuperar el perfil.'; end if;
 elsif public.ma2_review_stock(s.id,null,v,'verified_release',expiry,p_document,null) is distinct from 'available'
 then raise exception 'No se pudo recuperar la unidad.'; end if;
 if not exists(select 1 from public.stock_items where id=s.id and business_id is null
     and status='available' and family_hold_case_id is null and protected_delivery_id is null)
 then raise exception 'La unidad sigue bloqueada. Revisa Soporte.'; end if;
 return 'available';
end $$;
revoke execute on function public.ma2_cancel_assignment(uuid,timestamptz,text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.ma2_cancel_assignment(uuid,timestamptz,text,text,jsonb,boolean) to service_role;
