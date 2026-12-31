-- BORRADOR: NO APLICAR A PRODUCCION. Convertir a migración con CLI tras pruebas.
-- Validación transaccional conservadora, solo tienda principal, servicio autorizado.
create function public.ma2_merge_phone(v text) returns text
language sql immutable security invoker set search_path=public,pg_temp as $$
  select case when length(n)=10 then '52'||n when length(n)=13 and left(n,3)='521' then '52'||substr(n,4) else n end
  from (select regexp_replace(coalesce(v,''),'[^0-9]','','g') n) x
$$;
revoke execute on function public.ma2_merge_phone(text) from public,anon,authenticated;
grant execute on function public.ma2_merge_phone(text) to service_role;

create function public.ma2_merge_main_clients(
 p_source uuid,p_target uuid,p_source_version integer,p_target_version integer,
 p_old_phone text,p_new_phone text,p_new_whatsapp text,p_new_name text,
 p_ops_snapshot jsonb,p_patches jsonb,p_stock_snapshot jsonb,p_released_ids jsonb,p_docs jsonb
) returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 rec record; src public.ma2_ops_records; dst public.ma2_ops_records; actual integer;
begin
 if p_source=p_target or p_old_phone=p_new_phone or p_old_phone !~ '^[0-9]{11,15}$' or p_new_phone !~ '^[0-9]{11,15}$'
  or public.ma2_merge_phone(p_new_whatsapp)<>p_new_phone then raise exception 'Fichas o teléfonos inválidos.'; end if;
 -- Serialized snapshots: any intervening change aborts all writes, including encrypted documents.
 lock table public.ma2_ops_records,public.stock_items,public.ma2_released_stock_sales,
 public.notification_log,public.cyberdocs_orders,public.ma2_wallet_entries,
 public.ma2_customer_accounts,public.ma2_customer_orders,public.ma2_customer_invitations,
 public.ma2_activation_requests,public.ma2_recharge_requests,public.menu_admins,public.protected_deliveries
 in share row exclusive mode;
 select * into src from public.ma2_ops_records where id=p_source and module='clients' and status='active' and archived_at is null;
 select * into dst from public.ma2_ops_records where id=p_target and module='clients' and status='active' and archived_at is null;
 if src.id is null or dst.id is null or src.version<>p_source_version or dst.version<>p_target_version or src.price_tier is distinct from dst.price_tier or src.credit_mode is distinct from dst.credit_mode or dst.title<>p_new_name then
   raise exception 'Las fichas cambiaron.'; end if;
 -- Same-store authorization and encrypted references were examined by the authenticated server.
 -- Require exact snapshot equality before applying patches produced by that server.
 if exists (
  (select id,version from public.ma2_ops_records where archived_at is null
   except select id,version from jsonb_to_recordset(p_ops_snapshot) as x(id uuid,version integer))
  union all
  (select id,version from jsonb_to_recordset(p_ops_snapshot) as x(id uuid,version integer)
   except select id,version from public.ma2_ops_records where archived_at is null)
 ) then raise exception 'El historial cambió. Vuelve a intentar.'; end if;
 if exists(select 1 from public.ma2_wallet_entries where client_id in(p_source,p_target))
 or exists(select 1 from public.ma2_customer_accounts where client_id in(p_source,p_target))
 or exists(select 1 from public.ma2_customer_orders where client_id in(p_source,p_target))
 or exists(select 1 from public.ma2_customer_invitations where client_id in(p_source,p_target))
 or exists(select 1 from public.ma2_activation_requests where client_id in(p_source,p_target))
 or exists(select 1 from public.ma2_recharge_requests where client_id in(p_source,p_target))
 or exists(select 1 from public.menu_admins where client_id in(p_source,p_target))
 then raise exception 'Hay saldos, historial financiero o acceso web: requiere revisión adicional.'; end if;
 -- This first implementation intentionally refuses legacy and external orders of the duplicate.
 if exists(select 1 from public.cyberdocs_orders where public.ma2_merge_phone(whatsapp)=p_old_phone)
 or exists(select 1 from public.protected_deliveries where public.ma2_merge_phone(whatsapp)=p_old_phone)
 then raise exception 'Existen documentos u órdenes externas cuyo vínculo requiere revisión.';end if;
 if exists (
  (select id,updated_at from public.stock_items where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone
   except select id,updated_at from jsonb_to_recordset(p_stock_snapshot) as x(id uuid,updated_at timestamptz))
  union all
  (select id,updated_at from jsonb_to_recordset(p_stock_snapshot) as x(id uuid,updated_at timestamptz)
   except select id,updated_at from public.stock_items where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone)
 ) then raise exception 'El inventario cambió. Vuelve a intentar.'; end if;
 if exists (
  (select id from public.ma2_released_stock_sales where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone
   except select value::uuid from jsonb_array_elements_text(p_released_ids))
  union all
  (select value::uuid from jsonb_array_elements_text(p_released_ids)
   except select id from public.ma2_released_stock_sales where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone)
 ) then raise exception 'El historial de ventas cambió.'; end if;
 if exists(select 1 from public.stock_items s where s.business_id is null and public.ma2_merge_phone(s.client_whatsapp)=p_old_phone
 and s.protected_delivery_id is not null and not exists(select 1 from jsonb_to_recordset(p_docs) as d(id uuid,old text,detail text) where d.id=s.protected_delivery_id))
 then raise exception 'Falta un documento vinculado.';end if;
 for rec in select * from jsonb_to_recordset(p_docs) as x(id uuid,old text,detail text) loop
  if not exists(select 1 from public.stock_items s where s.business_id is null and public.ma2_merge_phone(s.client_whatsapp)=p_old_phone
    and (s.protected_delivery_id=rec.id or s.related_order_id=rec.id::text))
   and not exists(select 1 from public.ma2_released_stock_sales s where s.business_id is null and public.ma2_merge_phone(s.client_whatsapp)=p_old_phone and s.related_order_id=rec.id::text)
  then raise exception 'Documento no vinculado al origen.';end if;
  if exists(select 1 from public.stock_items s where s.protected_delivery_id=rec.id and (s.business_id is not null or public.ma2_merge_phone(s.client_whatsapp)<>p_old_phone))
  then raise exception 'Documento compartido con otra cuenta.'; end if;
  update public.notification_log set detail=rec.detail where id=rec.id and channel='protected_delivery' and delivery_business_id is null and detail=rec.old;
  get diagnostics actual=row_count;if actual<>1 then raise exception 'Un documento cambió.';end if;
 end loop;
 for rec in select * from jsonb_to_recordset(p_patches) as x(id uuid,version integer,detail text) loop
  if rec.id in(p_source,p_target) then raise exception 'Parche de ficha inválido.'; end if;
  update public.ma2_ops_records set payload_cipher=rec.detail,version=version+1,updated_at=clock_timestamp()
  where id=rec.id and version=rec.version and archived_at is null;
  get diagnostics actual=row_count;if actual<>1 then raise exception 'Cambió un registro.';end if;
 end loop;
 insert into public.stock_history(stock_id,business_id,action,detail)
 select id,null,'unificación de cliente','Ficha origen: '||p_source::text||' · Ficha destino: '||p_target::text
 from public.stock_items where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone;
 update public.stock_items set client_name=p_new_name,client_whatsapp=p_new_whatsapp,updated_at=clock_timestamp()
 where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone;
 update public.ma2_released_stock_sales set client_name=p_new_name,client_whatsapp=p_new_whatsapp
 where business_id is null and public.ma2_merge_phone(client_whatsapp)=p_old_phone;
 update public.ma2_ops_records set archived_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() where id=p_source;
 update public.ma2_ops_records set version=version+1,updated_at=clock_timestamp() where id=p_target;
 return true;
end $$;
revoke execute on function public.ma2_merge_main_clients(uuid,uuid,integer,integer,text,text,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ma2_merge_main_clients(uuid,uuid,integer,integer,text,text,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

create function public.ma2_reverse_main_delivery(
 p_id uuid,p_version timestamptz,p_request uuid,p_request_version integer,p_old_document text,p_document text,p_payload text
) returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare s public.stock_items; req public.ma2_ops_records; today date:=(now() at time zone 'America/Monterrey')::date; actual integer;
begin
 lock table public.ma2_ops_records,public.stock_items,public.ma2_released_stock_sales,public.notification_log,
 public.cyberdocs_orders,public.ma2_customer_orders in share row exclusive mode;
 select * into s from public.stock_items where id=p_id and business_id is null for update;
 if not found or s.updated_at is distinct from p_version or s.status not in('assigned','expiring')
 or s.delivered_on is null or coalesce(s.client_whatsapp,'')='' or s.provider_expires_on is null or s.provider_expires_on<=today
 or s.related_order_id is distinct from p_request::text or s.protected_delivery_id is distinct from p_request
 or s.account_type='split_parent' or s.parent_stock_id is not null or coalesce(cardinality(s.package_access_hashes),0)>0
 or s.support_case_id is not null or s.family_hold_case_id is not null or coalesce(s.username,'')='' or coalesce(s.password_cipher,'')=''
 then raise exception 'La cuenta no puede revertirse: verifica acceso, vigencia y asignación.';end if;
 if exists(select 1 from public.stock_items x where x.id<>s.id and (x.parent_stock_id=s.id or x.related_order_id=p_request::text or x.protected_delivery_id=p_request))
 or exists(select 1 from public.cyberdocs_orders where stock_item_id=s.id or notification_order_id=p_request or protected_delivery_id=p_request)
 or exists(select 1 from public.ma2_customer_orders where stock_id=s.id)
 or exists(select 1 from public.ma2_released_stock_sales where stock_id=s.id and related_order_id=p_request::text and delivered_on=s.delivered_on)
 then raise exception 'La entrega es compartida, externa o ya se revirtió.';end if;
 select * into req from public.ma2_ops_records where id=p_request and module='requests' and status='completed' and archived_at is null for update;
 if not found or req.version<>p_request_version then raise exception 'Cambió el pedido.';end if;
 update public.notification_log set status='revoked',detail=p_document where id=p_request and channel='protected_delivery' and delivery_business_id is null and detail=p_old_document;
 get diagnostics actual=row_count;if actual<>1 then raise exception 'El documento cambió.';end if;
 -- Keep status and sale data of request for finance reconciliation. Only link delivery is removed.
 update public.ma2_ops_records set payload_cipher=p_payload,version=version+1,updated_at=clock_timestamp() where id=p_request;
 insert into public.ma2_released_stock_sales(stock_id,business_id,platform,account_type,stock_kind,parent_stock_id,client_name,client_whatsapp,delivered_on,expires_on,sale_price,cost,related_order_id)
 values(s.id,null,s.platform,s.account_type,s.stock_kind,s.parent_stock_id,s.client_name,s.client_whatsapp,s.delivered_on,s.expires_on,coalesce(s.sale_price,0),coalesce(s.cost,0),s.related_order_id);
 insert into public.stock_history(stock_id,business_id,action,detail) values(s.id,null,'reversión de entrega','Pedido original: '||p_request::text||' · Historial e importe conservados');
 update public.stock_items set status='available',client_name='',client_whatsapp='',delivered_on=null,related_order_id='',protected_delivery_id=null,
 expires_on=s.provider_expires_on,starts_on_sale=false,sale_price=0,renewal_status='Acceso verificado',renewal_notified_at=null,updated_at=clock_timestamp()
 where id=s.id;
 return true;
end $$;
revoke execute on function public.ma2_reverse_main_delivery(uuid,timestamptz,uuid,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.ma2_reverse_main_delivery(uuid,timestamptz,uuid,integer,text,text,text) to service_role;
notify pgrst,'reload schema';
