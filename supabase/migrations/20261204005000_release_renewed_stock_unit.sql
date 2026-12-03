create function public.ma2_release_renewed_stock_unit(
  p_id uuid, p_version timestamptz, p_expiry date, p_document text
)
returns text language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  unit public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
  result text;
begin
  select * into unit from public.stock_items
    where id = p_id and business_id is null for update;

  if not found or unit.updated_at is distinct from p_version then
    raise exception 'La cuenta cambió. Actualiza el inventario.';
  end if;
  if unit.account_type = 'split_parent' or exists (
    select 1 from public.stock_items where parent_stock_id = unit.id
  ) then raise exception 'Valida los perfiles individualmente.'; end if;
  if unit.status not in ('expired', 'review') and (unit.expires_on is null or unit.expires_on >= today) then
    raise exception 'La vigencia anterior todavía está activa.';
  end if;

  -- Archive the old sale and close its access before changing provider validity.
  result := public.ma2_review_stock(p_id, null, p_version, 'verified_release', p_expiry, p_document, null);
  if result = 'available' and unit.stock_kind = 'complete' and unit.parent_stock_id is null then
    update public.stock_items set provider_expires_on = p_expiry where id = p_id;
  end if;
  return result;
end;
$$;
revoke execute on function public.ma2_release_renewed_stock_unit(uuid,timestamptz,date,text) from public,anon,authenticated;
grant execute on function public.ma2_release_renewed_stock_unit(uuid,timestamptz,date,text) to service_role;
notify pgrst, 'reload schema';
