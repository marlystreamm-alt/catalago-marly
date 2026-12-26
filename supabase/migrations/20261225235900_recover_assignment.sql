-- Only the main store. Archive and invalidate access in the same transaction.
create function public.ma2_cancel_assignment(p_id uuid,p_version timestamptz,p_document text,p_previous text)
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
    or s.delivered_on is null or s.support_case_id is not null or s.account_type='split_parent'
    or coalesce(s.renewal_status,'') in ('No renovó','Sin suscripción','Baja anticipada','No renovó · Validar cuenta','Pendiente de recuperación')
    or exists(select 1 from public.stock_items where parent_stock_id=s.id)
    or nullif(trim(s.username),'') is null or nullif(s.password_cipher,'') is null then
   raise exception 'Asignación no recuperable. Actualiza el inventario.';
 end if;
 if s.parent_stock_id is not null then
   select * into strict parent from public.stock_items where id=s.parent_stock_id and business_id is null for share;
   if parent.support_case_id is not null or parent.renewal_status in ('No renovó','Sin suscripción','Baja anticipada') then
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
   if not found or nullif(p_document,'') is null or exists(select 1 from public.stock_items
     where id<>s.id and protected_delivery_id=s.protected_delivery_id)
   then raise exception 'Acceso compartido o modificado. Revisa la entrega antes de recuperar.'; end if;
 end if;
 perform public.ma2_review_stock(s.id,null,p_version,'early_cancel',null,p_document,'Cancelación de asignación');
 select updated_at into strict v from public.stock_items where id=s.id and status='expired';
 if public.ma2_review_stock(s.id,null,v,'verified_release',expiry,p_document,null) is distinct from 'available'
 then raise exception 'No se pudo recuperar la unidad.'; end if;
 return 'available';
end $$;
revoke execute on function public.ma2_cancel_assignment(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.ma2_cancel_assignment(uuid,timestamptz,text,text) to service_role;
