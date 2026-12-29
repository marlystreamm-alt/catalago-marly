create or replace function public.ma2_stock_confirmed_pair_refs()
returns table(numero smallint,tanda smallint,disney uuid,vix uuid,pending boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if to_regclass('ma2_pares_261226.pares') is null then return; end if;
 if exists(select 1 from ma2_pares_261226.pares p
   left join public.stock_items d on d.id=p.disney
   left join public.stock_items v on v.id=p.vix
   where (d.id is null or v.id is null or d.business_id is not null or v.business_id is not null)) then
   raise exception 'Requiere conciliación de las parejas; no se listan accesos parciales';
 end if;
 return query select p.numero,p.tanda,p.disney,p.vix,p.pedido is null
 from ma2_pares_261226.pares p
 join public.stock_items d on d.id=p.disney and d.business_id is null
 join public.stock_items v on v.id=p.vix and v.business_id is null
 order by p.numero;
end $$;
revoke all on function public.ma2_stock_confirmed_pair_refs() from public,anon,authenticated;
grant execute on function public.ma2_stock_confirmed_pair_refs() to service_role;

create function public.ma2_package_action(p_number integer,p_disney uuid,p_vix uuid,
 p_dversion timestamptz,p_vversion timestamptz,p_action text,p_notes text[],p_expiry date,p_move uuid,p_users text[],p_cipher text[])
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare
 a public.stock_items%rowtype;
 b public.stock_items%rowtype;
 sold boolean;
begin
 perform 1 from public.stock_items where id in (p_disney,p_vix) and business_id is null order by id for update;
 select pedido is not null into strict sold from ma2_pares_261226.pares
 where numero=p_number and disney=p_disney and vix=p_vix for update;
 select * into strict a from public.stock_items where id=p_disney and business_id is null;
 select * into strict b from public.stock_items where id=p_vix and business_id is null;
 if a.updated_at is distinct from p_dversion or b.updated_at is distinct from p_vversion then
  raise exception 'El paquete cambió. Actualiza el inventario.';
 end if;
 if p_action='edit' and cardinality(p_notes)=2 and length(p_notes[1])<=1000 and length(p_notes[2])<=1000 then
  if cardinality(p_users)>0 then
   if sold or a.status<>'available' or b.status<>'available' or cardinality(p_users)<>2 or cardinality(p_cipher)<>2
    or nullif(trim(p_users[1]),'') is null or nullif(trim(p_users[2]),'') is null then raise exception 'Accesos no editables';end if;
   update public.stock_items set username=case when id=a.id then p_users[1] else p_users[2] end,
    password_cipher=coalesce(nullif(case when id=a.id then p_cipher[1] else p_cipher[2] end,''),password_cipher)
    where id in (a.id,b.id) and business_id is null;
  end if;
  update public.stock_items set notes=case when id=a.id then p_notes[1] else p_notes[2] end,
   updated_at=clock_timestamp() where id in (a.id,b.id) and business_id is null;
 elsif p_action='renew' and sold and p_expiry is not null and a.related_order_id=b.related_order_id
 and nullif(a.related_order_id,'') is not null and a.client_name=b.client_name and a.client_whatsapp=b.client_whatsapp then
  if p_move is not null then
   perform public.ma2_renew_stock_with_payment(a.id,a.updated_at,p_expiry,p_move);
  else
   perform public.ma2_confirm_stock_renewal(a.id,null,a.updated_at,p_expiry);
  end if;
  perform public.ma2_confirm_stock_renewal(b.id,null,b.updated_at,p_expiry);
 else raise exception 'Acción de paquete no válida.';
 end if;
 insert into public.stock_history(stock_id,business_id,action,detail)
 select id,null,case when p_action='edit' then 'Edición de paquete' else 'Renovación de paquete' end,
 'Paquete #'||p_number::text||case when p_action='edit' then ' · Cambios guardados' else ' · '||p_expiry::text end
 from public.stock_items where id in (a.id,b.id);
 return true;
end $$;
revoke all on function public.ma2_package_action(integer,uuid,uuid,timestamptz,timestamptz,text,text[],date,uuid,text[],text[]) from public,anon,authenticated;
grant execute on function public.ma2_package_action(integer,uuid,uuid,timestamptz,timestamptz,text,text[],date,uuid,text[],text[]) to service_role;
