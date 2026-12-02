alter table public.ma2_product_prices add column request_requirements jsonb;
alter table public.orders add column request_attachments_cipher text;

create function public.ma2_buy_configured_request(
  p_id uuid, p_client uuid, p_product text, p_tier text, p_name text,
  p_email text, p_phone text, p_details text, p_attachments text, p_requirements jsonb
) returns boolean
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare created boolean;
begin
  perform 1 from public.ma2_product_prices
    where product_key = p_product and request_requirements = p_requirements for share;
  if not found then raise exception 'Cambiaron los requisitos. Vuelve a abrir el producto.'; end if;
  if length(coalesce(p_attachments, '')) > 4000000 then
    raise exception 'Los archivos exceden el tamaño permitido';
  end if;
  created := public.ma2_buy_on_request_with_details(
    p_id, p_client, p_product, p_tier, p_name, p_email, p_phone, p_details
  );
  if created and p_attachments is not null then
    update public.orders set request_attachments_cipher = p_attachments
      where id = p_id and catalog_id = 'store-ma2';
  end if;
  return created;
end;
$$;
revoke execute on function public.ma2_buy_configured_request(uuid,uuid,text,text,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.ma2_buy_configured_request(uuid,uuid,text,text,text,text,text,text,text,jsonb) to service_role;
