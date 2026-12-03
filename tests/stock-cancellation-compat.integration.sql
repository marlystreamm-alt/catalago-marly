begin;
do $$
declare
 today date:=(now() at time zone 'America/Monterrey')::date;
 s uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); v timestamptz;
 root_id uuid:=gen_random_uuid(); child_id uuid:=gen_random_uuid(); doc uuid:=gen_random_uuid(); vr timestamptz; vc timestamptz; fam jsonb;
 legacy_id uuid:=gen_random_uuid(); lv timestamptz;
begin
 insert into public.ma2_ops_records(id,module,title,status,payload_cipher) values(c,'clients','QA cancel','active','fixture');
 insert into public.notification_log(id,channel,kind,attempt,status,detail) values(d,'protected_delivery','delivery',0,'active','fixture');
 insert into public.stock_items(id,platform,account_type,username,password_cipher,status,client_name,client_whatsapp,delivered_on,expires_on,provider_expires_on,sale_price,cost,related_order_id,protected_delivery_id)
 values(s,'QA early cancel','Completa','fixture@example.invalid','fixture','assigned','QA','528440000000',today-5,today+30,today+20,85,30,o::text,d);
 select updated_at into v from public.stock_items where id=s;
 insert into public.ma2_customer_orders(id,client_id,stock_id,amount_cents,title,detail,expires_on) values(o,c,s,8500,'QA','{}',today+30);
 perform public.ma2_review_stock(s,null,v,'early_cancel',null,'revoked fixture','Proveedor canceló el acceso');
 if not exists(select 1 from public.stock_items where id=s and status='expired' and expires_on=today+30 and renewal_status='Baja anticipada') then raise exception 'La baja individual no conservó vigencias';end if;
 if not exists(select 1 from public.ma2_customer_orders where id=o and expires_on<today) then raise exception 'No se revocó el pedido';end if;
 if not exists(select 1 from public.notification_log where id=d and status='revoked') then raise exception 'No se revocó el documento';end if;
 if not exists(select 1 from public.stock_history where stock_id=s and action='baja anticipada individual' and detail like '%Proveedor canceló el acceso%' and detail like '%Fecha de baja%') then raise exception 'Falta historial individual';end if;
 if exists(select 1 from public.ma2_wallet_entries where client_id=c) then raise exception 'Se alteró el saldo';end if;

 insert into public.notification_log(id,channel,kind,attempt,status,detail) values(doc,'protected_delivery','delivery',0,'active','fixture');
 insert into public.stock_items(id,platform,account_type,username,password_cipher,status,expires_on,provider_expires_on,protected_delivery_id,stock_kind)
 values(root_id,'QA family early cancel','split_parent','fixture','fixture','assigned',today+30,today+20,doc,'complete');
 insert into public.stock_items(id,platform,account_type,username,password_cipher,status,expires_on,provider_expires_on,protected_delivery_id,stock_kind,parent_stock_id)
 values(child_id,'QA family early cancel','Perfil','','','assigned',today+30,today+20,doc,'profile',root_id);
 select updated_at into vr from public.stock_items where id=root_id;
 select updated_at into vc from public.stock_items where id=child_id;
 fam:=jsonb_build_array(jsonb_build_object('id',root_id,'version',vr,'reason','Cancelación colectiva proveedor','document','revoked family fixture'),jsonb_build_object('id',child_id,'version',vc,'reason','Cancelación colectiva proveedor','document','revoked family fixture'));
 perform public.ma2_verify_stock_family(root_id,fam,'early_cancel_collective',null);
 if exists(select 1 from public.stock_items where id in(root_id,child_id) and (status<>'expired' or expires_on<>today+30 or renewal_status<>'Baja anticipada')) then raise exception 'La baja colectiva no conservó vigencias';end if;
 if (select count(*) from public.stock_history where stock_id in(root_id,child_id) and action='baja anticipada colectiva' and detail like '%Cancelación colectiva proveedor%' and detail like '%Fecha de baja%')<>2 then raise exception 'Falta historial colectivo';end if;
 if not exists(select 1 from public.notification_log where id=doc and status='revoked') then raise exception 'No se revocó documento colectivo';end if;

 insert into public.stock_items(id,platform,account_type,username,password_cipher,status,expires_on) values(legacy_id,'QA legacy','Completa','fixture','fixture','assigned',today+30);
 select updated_at into lv from public.stock_items where id=legacy_id;
 perform public.ma2_review_stock(legacy_id,null,lv,'verified_invalid',null,null,null);
 if not exists(select 1 from public.stock_items where id=legacy_id and status='expired' and renewal_status='Sin suscripción' and expires_on=today+30) then raise exception 'Cambió la verificación anterior de sin suscripción';end if;
end
$$;
rollback;
select 'PASS: nuevas bajas con motivo y fecha; verificación anterior de sin suscripción compatible; saldos intactos' as verification;