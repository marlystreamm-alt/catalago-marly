create function public.ma2_buy_on_request_with_details(
  p_id uuid, p_client uuid, p_product text, p_tier text,
  p_name text, p_email text, p_phone text, p_details text
) returns boolean
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  created boolean;
begin
  if char_length(coalesce(p_details, '')) > 600 then
    raise exception 'Los datos para el trámite son demasiado largos';
  end if;
  created := public.ma2_buy_on_request(p_id, p_client, p_product, p_tier, p_name, p_email, p_phone);
  if created and nullif(btrim(p_details), '') is not null then
    update public.orders
      set message = message || E'\nDatos para el trámite:\n' || btrim(p_details)
      where id = p_id and catalog_id = 'store-ma2';
  end if;
  return created;
end;
$function$;
revoke execute on function public.ma2_buy_on_request_with_details(uuid, uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ma2_buy_on_request_with_details(uuid, uuid, text, text, text, text, text, text) to service_role;
