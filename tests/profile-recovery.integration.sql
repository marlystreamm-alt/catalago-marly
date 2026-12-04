begin;
do $$
declare
  root uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  version_at timestamptz := now();
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  insert into public.stock_items(id,platform,stock_kind,account_type,status,username,password_cipher,updated_at,provider_expires_on)
  values(root,'Paramount+','complete','split_parent','expired','fixture','fixture',version_at,today+30);
  insert into public.stock_items(id,platform,stock_kind,account_type,status,username,password_cipher,updated_at,provider_expires_on,
    parent_stock_id,client_name,related_order_id,expires_on,delivered_on)
  values(profile,'Paramount+','profile','Perfil','assigned','fixture','fixture',version_at,today+30,
    root,'Cliente QA','venta-fixture',today-1,today-31);

  perform public.ma2_release_paramount_profile(profile,version_at,null,null,false);
  if (select status from public.stock_items where id=profile)<>'review'
    or (select renewal_status from public.stock_items where id=profile)<>'Pendiente de recuperación' then
    raise exception 'Paramount debería quedar pendiente de recuperación';
  end if;

  begin
    perform public.ma2_restore_complete_stock(root,version_at);
    raise exception using errcode='ZX001',message='Se restauró una cuenta con perfil pendiente';
  exception when raise_exception then null;
  end;

  select updated_at into version_at from public.stock_items where id=profile;
  begin
    perform public.ma2_release_renewed_stock_unit(profile,version_at,null,null);
    raise exception using errcode='ZX001',message='Se liberó Paramount sin confirmación manual';
  exception when raise_exception then null;
  end;

  perform public.ma2_release_paramount_profile(profile,version_at,null,null,true);
  if (select status from public.stock_items where id=profile)<>'available'
    or not exists(select 1 from public.ma2_released_stock_sales where stock_id=profile and client_name='Cliente QA') then
    raise exception 'La liberación confirmada debe archivar la asignación';
  end if;

  select updated_at into version_at from public.stock_items where id=root;
  perform public.ma2_restore_complete_stock(root,version_at);
  if (select status from public.stock_items where id=root)<>'available'
    or (select account_type from public.stock_items where id=root)<>'Completa'
    or (select status from public.stock_items where id=profile)<>'expired'
    or (select parent_stock_id from public.stock_items where id=profile) is not null
    or not exists(select 1 from public.stock_history where stock_id=profile and action='perfil reintegrado') then
    raise exception 'La recuperación no conservó la cuenta, los perfiles o el historial';
  end if;
end;
$$;
rollback;
