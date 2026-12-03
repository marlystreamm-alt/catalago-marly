create function public.ma2_support_replacement_eligible(candidate public.stock_items, original public.stock_items,today date)
returns boolean language sql stable security invoker set search_path=public,pg_temp as $$
  select candidate.id<>original.id and candidate.business_id is null and not (
    candidate.status<>'available' or candidate.support_case_id is not null
    or candidate.account_type='split_parent' or candidate.username='' or candidate.password_cipher=''
    or coalesce(candidate.parent_stock_id=original.id,false)
    or (candidate.parent_stock_id is not null and candidate.parent_stock_id is not distinct from original.parent_stock_id)
    or lower(candidate.username)=lower(original.username)
    or candidate.client_name<>'' or candidate.client_whatsapp<>'' or candidate.delivered_on is not null
    or candidate.related_order_id<>'' or candidate.protected_delivery_id is not null
    or exists(select 1 from public.stock_items child where child.parent_stock_id=candidate.id)
    or public.ma2_pricing_key(candidate.platform,candidate.stock_kind,candidate.duration_months)
      <>public.ma2_pricing_key(original.platform,original.stock_kind,original.duration_months)
    or coalesce(least(candidate.provider_expires_on,
      case when candidate.starts_on_sale then (today+make_interval(months=>candidate.duration_months))::date
        else candidate.expires_on end),'-infinity'::date)<original.expires_on
  );
$$;

create function public.ma2_support_replacement_options(p_case uuid)
returns table(id uuid, label text, version timestamptz) language sql stable security invoker set search_path=public,pg_temp as $$
  select candidate.id, concat_ws(' · ',candidate.platform,nullif(candidate.profile_name,''),nullif(candidate.provider,''),right(candidate.id::text,6)), candidate.updated_at
  from public.ma2_ops_records report
  join public.stock_items original on original.id=report.support_stock_id and original.support_case_id=report.id
  cross join public.stock_items candidate
  where report.id=p_case and report.module='reports' and report.status<>'resolved' and report.archived_at is null
    and original.business_id is null and original.expires_on >= (now() at time zone 'America/Monterrey')::date
    and candidate.business_id is null and candidate.status='available'
    and public.ma2_support_replacement_eligible(candidate,original,(now() at time zone 'America/Monterrey')::date)
  order by candidate.expires_on nulls last, candidate.id limit 100;
$$;

-- A stock replacement and its protected handoff either both succeed or both roll back.
create function public.ma2_support_use_stock(
  p_case uuid, p_version integer, p_payload text, p_document_id uuid, p_document text,
  p_stock uuid, p_stock_version timestamptz
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  report public.ma2_ops_records;
  original public.stock_items;
  candidate public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  select * into report from public.ma2_ops_records where id=p_case and module='reports'
    and status<>'resolved' and version=p_version and archived_at is null for update;
  if not found then raise exception 'El reporte cambió. Actualiza antes de asignar.'; end if;
  select * into original from public.stock_items where id=report.support_stock_id and business_id is null
    and status='provider_replacement' and support_case_id=p_case for update;
  if not found or original.expires_on is null or original.expires_on<today then
    raise exception 'La entrega original necesita una vigencia activa.';
  end if;
  if p_stock=original.id then raise exception 'Selecciona otra cuenta.'; end if;
  select * into candidate from public.stock_items where id=p_stock and business_id is null
    and updated_at=p_stock_version for update;
  if not found or not coalesce(public.ma2_support_replacement_eligible(candidate,original,today),false)
  then raise exception 'La cuenta seleccionada ya no está disponible o no cubre la vigencia.'; end if;
  perform public.ma2_support_add_replacement(p_case,p_version,p_payload,p_document_id,p_document);
  update public.stock_items set status='assigned',client_name=original.client_name,
    client_whatsapp=original.client_whatsapp,expires_on=original.expires_on,starts_on_sale=false,
    protected_delivery_id=p_document_id,sale_price=0,renewal_status='Reposición de Soporte',
    updated_at=clock_timestamp() where id=candidate.id;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(candidate.id,null,'reposición de soporte',p_case::text);
end $$;

-- Uses the existing provider record and backed-up encrypted notification storage.
create function public.ma2_provider_credit_post(
  p_provider uuid,p_provider_version integer,p_provider_payload text,p_entry uuid,p_kind text,p_entry_payload text,
  p_case uuid,p_case_version integer,p_case_payload text
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if p_kind not in ('credit','consumption') then raise exception 'Movimiento inválido.'; end if;
  perform 1 from public.ma2_ops_records where id=p_provider and module='providers' and archived_at is null for update;
  if not found then raise exception 'Proveedor no disponible.'; end if;
  if exists(select 1 from public.notification_log where id=p_entry and channel='provider_credit:'||p_provider::text
    and kind=p_kind) then return; end if;
  if p_case is not null then
    if p_case<>p_entry or p_kind<>'credit' then raise exception 'Movimiento de garantía inválido.'; end if;
    perform public.ma2_update_stock_support(p_case,p_case_version,p_case_payload,'keep','Saldo a favor confirmado',null);
  end if;
  update public.ma2_ops_records set payload_cipher=p_provider_payload,version=version+1,updated_at=clock_timestamp()
    where id=p_provider and version=p_provider_version;
  if not found then raise exception 'El saldo cambió. Actualiza antes de guardar.'; end if;
  insert into public.notification_log(id,channel,kind,status,detail)
    values(p_entry,'provider_credit:'||p_provider::text,p_kind,'confirmed',p_entry_payload);
end $$;

revoke all on function public.ma2_support_replacement_eligible(public.stock_items,public.stock_items,date),
  public.ma2_support_replacement_options(uuid), public.ma2_support_use_stock(uuid,integer,text,uuid,text,uuid,timestamptz),
  public.ma2_provider_credit_post(uuid,integer,text,uuid,text,text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.ma2_support_replacement_eligible(public.stock_items,public.stock_items,date),
  public.ma2_support_replacement_options(uuid), public.ma2_support_use_stock(uuid,integer,text,uuid,text,uuid,timestamptz),
  public.ma2_provider_credit_post(uuid,integer,text,uuid,text,text,uuid,integer,text) to service_role;
notify pgrst,'reload schema';
