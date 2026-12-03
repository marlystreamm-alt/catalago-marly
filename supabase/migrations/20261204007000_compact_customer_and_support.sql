alter table public.ma2_ops_records
  add column credit_mode text not null default 'automatic' check (credit_mode in ('manual','automatic')),
  add column support_stock_id uuid;
alter table public.stock_items add column support_case_id uuid references public.ma2_ops_records(id);

create or replace function public.ma2_recharge_settle(p_event uuid) returns text
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  e public.ma2_recharge_events;
  cfg public.ma2_recharge_config;
  request public.ma2_recharge_requests;
  credit bigint;
  selected_mode text;
begin
  select * into cfg from public.ma2_recharge_config where id = 1 for update;
  if not found or not coalesce((cfg.settings->>'enabled')::boolean, false) then return 'review'; end if;
  select * into e from public.ma2_recharge_events where id = p_event for update;
  if not found then raise exception 'Aviso no disponible'; end if;
  if e.status = 'credited' then return 'credited'; end if;
  if not e.verified or e.finance_direction = 'expense'
    or e.config_signature <> coalesce(cfg.tested_signature, '') or e.transfer_key is null
    or e.amount_cents is null or e.received_at < cfg.started_at then return 'review'; end if;
  perform pg_advisory_xact_lock(hashtextextended(e.transfer_key, 0));
  if exists (select 1 from public.ma2_recharge_events where transfer_key = e.transfer_key and status = 'credited') then
    update public.ma2_recharge_events set status = 'duplicate', reason = 'Transacción ya acreditada' where id = e.id;
    return 'duplicate';
  end if;
  select * into request from public.ma2_recharge_requests
  where reference = e.reference and payable_cents = e.amount_cents
    and status in ('pending', 'expired') and created_at <= e.received_at and expires_at >= e.received_at
  for update;
  if not found then
    update public.ma2_recharge_events set reason = 'Sin referencia e importe exactos de una recarga vigente' where id = e.id;
    return 'review';
  end if;
  select credit_mode into selected_mode from public.ma2_ops_records where id=request.client_id for update;
  if selected_mode = 'manual' then
    update public.ma2_recharge_events
    set status='review', request_id=request.id, reason='Cliente configurado para acreditación manual'
    where id=e.id;
    return 'review';
  end if;
  credit := request.payable_cents + round(request.amount_cents * request.bonus_percent / 100.0)::bigint;
  perform public.ma2_wallet_post(request.client_id, credit, 'recharge', 'Recarga automática · referencia ' || request.reference, request.id);
  update public.ma2_recharge_requests set status = 'credited', credited_at = now() where id = request.id;
  update public.ma2_recharge_events set status = 'credited', request_id = request.id, reason = 'Saldo acreditado' where id = e.id;
  return 'credited';
end;
$$;

-- Any path attempting to sell, release or delete held inventory must respect the open case.
create function public.ma2_guard_stock_support() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if old.support_case_id is not null and exists (
    select 1 from public.ma2_ops_records where id=old.support_case_id and status<>'resolved'
  ) then
    if tg_op='DELETE' then raise exception 'Resuelve el reporte antes de retirar la cuenta.'; end if;
    if new.status<>'provider_replacement' or new.support_case_id is distinct from old.support_case_id
      or new.related_order_id is distinct from old.related_order_id
      or new.protected_delivery_id is distinct from old.protected_delivery_id
      or new.expires_on is distinct from old.expires_on
      or new.delivered_on is distinct from old.delivered_on
      or new.cost is distinct from old.cost or new.sale_price is distinct from old.sale_price
      or new.client_whatsapp is distinct from old.client_whatsapp
      or new.client_name is distinct from old.client_name then
      raise exception 'La cuenta está bloqueada en Soporte.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger ma2_guard_stock_support before update or delete on public.stock_items
for each row execute function public.ma2_guard_stock_support();

create function public.ma2_create_stock_support(
  p_stock uuid, p_version timestamptz, p_case uuid, p_title text, p_payload text, p_snapshot text
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare unit public.stock_items;
begin
  select * into unit from public.stock_items where id=p_stock and business_id is null for update;
  if not found then raise exception 'Cuenta no disponible.'; end if;
  if unit.support_case_id is not null then return unit.support_case_id; end if;
  if unit.updated_at is distinct from p_version then raise exception 'La cuenta cambió. Actualiza antes de reportarla.'; end if;
  if unit.account_type='split_parent' or exists(select 1 from public.stock_items where parent_stock_id=unit.id) then
    raise exception 'Selecciona el perfil específico que presenta la falla.';
  end if;
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher,support_stock_id)
    values(p_case,'reports',p_title,'pending',p_payload,p_stock);
  insert into public.notification_log(channel,kind,status,detail)
    values('support_snapshot:'||p_case::text,'snapshot',unit.status,p_snapshot);
  update public.stock_items set status='provider_replacement',support_case_id=p_case,updated_at=clock_timestamp() where id=p_stock;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(p_stock,null,'reporte de soporte',p_case::text);
  return p_case;
end $$;

create function public.ma2_update_stock_support(
  p_case uuid, p_version integer, p_payload text, p_resolution text, p_event text, p_document text
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare report public.ma2_ops_records;
  prior_status text;
  unit_version timestamptz;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  select * into report from public.ma2_ops_records
    where id=p_case and module='reports' and support_stock_id is not null and archived_at is null for update;
  if not found or report.version<>p_version then raise exception 'El reporte cambió. Actualiza Soporte.'; end if;
  if p_resolution not in ('keep','solved','failed') then raise exception 'Resolución inválida.'; end if;
  if report.status='resolved' and p_resolution<>'keep' then raise exception 'El reporte ya fue cerrado.'; end if;
  update public.ma2_ops_records set payload_cipher=p_payload,version=version+1,
    status=case when p_resolution='keep' and report.status<>'resolved' then 'in_progress'
      when p_resolution='keep' then report.status else 'resolved' end, updated_at=clock_timestamp() where id=p_case;
  if p_resolution<>'keep' then
    select updated_at into unit_version from public.stock_items
      where id=report.support_stock_id and business_id is null and support_case_id=p_case for update;
    if not found then raise exception 'La cuenta ya no está vinculada al reporte.'; end if;
    if p_resolution='failed' then
      perform public.ma2_review_stock(report.support_stock_id,null,unit_version,'verified_invalid',null,p_document,null);
    end if;
    select status into strict prior_status from public.notification_log where channel='support_snapshot:'||p_case::text;
    update public.stock_items
    set status=case when p_resolution='failed' or expires_on<today then 'expired'
      when prior_status='provider_replacement' then case when delivered_on is not null then 'assigned' else 'review' end
      else prior_status end,
      support_case_id=null,updated_at=clock_timestamp()
    where id=report.support_stock_id and business_id is null and support_case_id=p_case;
    if not found then raise exception 'La cuenta ya no está vinculada al reporte.'; end if;
  end if;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(report.support_stock_id,null,'seguimiento de soporte',left(p_event,160));
end $$;

revoke execute on function public.ma2_guard_stock_support(), public.ma2_create_stock_support(uuid,timestamptz,uuid,text,text,text),
  public.ma2_update_stock_support(uuid,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.ma2_create_stock_support(uuid,timestamptz,uuid,text,text,text),
  public.ma2_update_stock_support(uuid,integer,text,text,text,text) to service_role;
notify pgrst,'reload schema';

create function public.ma2_support_add_replacement(
  p_case uuid, p_version integer, p_payload text, p_document_id uuid, p_document text
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  perform 1 from public.ma2_ops_records
    where id=p_case and module='reports' and support_stock_id is not null and status<>'resolved'
      and version=p_version and archived_at is null for update;
  if not found then raise exception 'El reporte ya cambió o está cerrado.'; end if;
  insert into public.notification_log(id,channel,kind,status,detail,attempt)
    values(p_document_id,'protected_delivery','delivery','active',p_document,0);
  perform public.ma2_update_stock_support(p_case,p_version,p_payload,'keep','Entrega de reemplazo preparada',null);
end $$;
revoke execute on function public.ma2_support_add_replacement(uuid,integer,text,uuid,text) from public,anon,authenticated;
grant execute on function public.ma2_support_add_replacement(uuid,integer,text,uuid,text) to service_role;
notify pgrst,'reload schema';
