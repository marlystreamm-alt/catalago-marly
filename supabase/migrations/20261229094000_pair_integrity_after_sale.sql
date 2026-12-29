-- Additive protection for the existing registered pairs only. No business data writes.
create function ma2_pares_261226.proteger_vendida()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare p ma2_pares_261226.pares%rowtype; a public.stock_items%rowtype; b public.stock_items%rowtype;
begin
 select * into p from ma2_pares_261226.pares where old.id in(disney,vix) for update;
 if not found or p.pedido is null then return null; end if;
 select * into strict a from public.stock_items where id=p.disney;
 select * into strict b from public.stock_items where id=p.vix;
 if (a.business_id is null and b.business_id is null and a.parent_stock_id is null and b.parent_stock_id is null
     and a.platform='Disney Anual' and b.platform='ViX Premium Anual'
     and a.cost=35 and b.cost=25 and a.stock_kind='complete' and b.stock_kind='complete'
     and a.related_order_id=p.pedido and b.related_order_id=p.pedido
     and a.client_name=b.client_name and a.client_whatsapp=b.client_whatsapp
     and a.delivered_on is not null and a.delivered_on=b.delivered_on
     and a.protected_delivery_id is not distinct from b.protected_delivery_id
     and a.expires_on is not distinct from b.expires_on
     and a.status<>'available' and b.status<>'available') is not true then
   raise exception 'El paquete vendido conserva ambos accesos; usa las acciones del paquete.';
 end if;
 return null;
end $$;
revoke all on function ma2_pares_261226.proteger_vendida() from public,anon,authenticated;
create constraint trigger ma2_pair_sold_integrity after update or delete on public.stock_items
 deferrable initially deferred for each row execute function ma2_pares_261226.proteger_vendida();
