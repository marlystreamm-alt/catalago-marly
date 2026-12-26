-- Operational changes. No existing commercial records are rewritten.
alter table public.stock_items add column if not exists provider_verified_on date,
  add column if not exists family_hold_case_id uuid,
  add column if not exists customer_duration_months integer check(customer_duration_months between 1 and 36);

create function public.ma2_stock_still_working(p_id uuid, p_version timestamptz)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  unit public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  select * into unit from public.stock_items where id=p_id and business_id is null for update;
  if not found or unit.updated_at is distinct from p_version or unit.support_case_id is not null or unit.family_hold_case_id is not null
    or unit.account_type='split_parent' or exists(select 1 from public.stock_items where parent_stock_id=p_id)
    or unit.renewal_status in ('Sin suscripción','Baja anticipada') then
    raise exception 'La cuenta cambió o tiene una incidencia pendiente.';
  end if;
  update public.stock_items set provider_verified_on=today, updated_at=clock_timestamp() where id=p_id;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(p_id,null,'acceso verificado','Sigue funcionando · '||today::text);
end $$;

-- Wrap the existing delivery transaction for the daily workflow. A previously captured
-- payment can be attached instead of posting another income to the ledger.
create function public.ma2_manual_delivery_with_receipt(
  p_request uuid,p_client uuid,p_client_version integer,p_stock uuid,p_stock_version timestamptz,
  p_name text,p_phone text,p_cents bigint,p_expiry date,p_title text,p_payload text,p_document text,
  p_account uuid,p_move uuid,p_months integer default null
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  payment public.ma2_finance_moves;
  retry boolean;
  day date := (now() at time zone 'America/Monterrey')::date;
begin
  if p_months is not null and p_months not between 1 and 36 then raise exception 'Duración inválida.'; end if;
  if p_cents>0 and (p_account is null)=(p_move is null) then
    raise exception 'Selecciona una cuenta receptora o vincula un ingreso existente.';
  end if;
  perform 1 from public.ma2_ops_records where id=p_client for update;
  perform 1 from public.stock_items where id=p_stock and business_id is null for update;
  select exists(select 1 from public.ma2_ops_records where id=p_request and module='requests' and status='completed') into retry;
  perform public.ma2_manual_wallet_delivery(p_request,p_client,p_client_version,p_stock,p_stock_version,
    p_name,p_phone,p_cents,p_expiry,p_title,p_payload,p_document);
  if p_months is not null then
    if exists(select 1 from public.stock_items where id=p_stock and customer_duration_months is not null
      and customer_duration_months<>p_months and retry) then
      raise exception 'La entrega ya tiene otra duración guardada.';
    end if;
    update public.stock_items set customer_duration_months=p_months where id=p_stock and customer_duration_months is distinct from p_months;
  end if;
  if p_cents=0 then return p_request; end if;
  if p_move is not null then
    select * into payment from public.ma2_finance_moves where id=p_move for update;
    if not found or payment.amount_cents<>p_cents or payment.kind<>'income' or payment.voided_at is not null
      or payment.source_key is not null or (payment.sale_payment_for is not null and payment.sale_payment_for<>p_request)
      or exists(select 1 from public.ma2_finance_moves where sale_payment_for=p_request and id<>p_move and voided_at is null) then
      raise exception 'Ese ingreso no corresponde al importe o ya está vinculado.';
    end if;
    update public.ma2_finance_moves set sale_payment_for=p_request where id=p_move;
  else
    select * into payment from public.ma2_finance_moves where source_key='stock-delivery:'||p_request::text;
    if found and (payment.account_id<>p_account or payment.amount_cents<>p_cents or payment.voided_at is not null) then
      raise exception 'Ya existe un ingreso distinto para esta venta.';
    end if;
    if exists(select 1 from public.ma2_finance_moves where sale_payment_for=p_request and source_key is distinct from 'stock-delivery:'||p_request::text and voided_at is null) then
      raise exception 'La venta ya tiene otro ingreso vinculado.';
    end if;
    insert into public.ma2_finance_moves(id,kind,account_id,amount_cents,occurred_on,category,note,reference,source_key,sale_payment_for)
      values(p_request,'income',p_account,p_cents,day,'Venta de Stock',p_title,'','stock-delivery:'||p_request::text,p_request)
      on conflict (source_key) do nothing;
  end if;
  return p_request;
end $$;

create function public.ma2_renew_stock_record_payment(
  p_id uuid,p_version timestamptz,p_expiry date,p_receipt uuid,p_account uuid,p_cents bigint,p_paid_on date
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  unit public.stock_items;
  booked public.ma2_finance_moves;
  payment_key text := 'stock-renewal:'||p_id::text||':'||p_expiry::text||':'||extract(epoch from p_version)::text;
begin
  if p_receipt is null or p_account is null or p_cents is null or p_cents not between 1 and 100000000
    or p_paid_on is null or p_paid_on>(now() at time zone 'America/Monterrey')::date then
    raise exception 'Revisa la fecha, cuenta e importe del pago.';
  end if;
  select * into unit from public.stock_items where id=p_id and business_id is null for update;
  if not found then raise exception 'No se encontró la asignación de MA².'; end if;
  select * into booked from public.ma2_finance_moves where source_key=payment_key;
  if found then
    if booked.id=p_receipt and booked.account_id=p_account and booked.amount_cents=p_cents
       and booked.occurred_on=p_paid_on and booked.voided_at is null then return; end if;
    raise exception 'La renovación ya tiene otro pago registrado.';
  end if;
  perform public.ma2_confirm_stock_renewal(p_id,null,p_version,p_expiry);
  insert into public.ma2_finance_moves(id,kind,account_id,amount_cents,occurred_on,category,note,reference,source_key)
    values(p_receipt,'income',p_account,p_cents,p_paid_on,'Renovación de Stock',unit.platform,'',payment_key);
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(p_id,null,'pago de renovación','Pago del '||p_paid_on::text);
end $$;

-- Rank eligible units by actual coverage, including inherited provider dates.
create or replace function public.ma2_support_replacement_eligible(candidate public.stock_items, original public.stock_items,today date)
returns boolean language sql stable security invoker set search_path=public,pg_temp as $$
  select (candidate).id<>(original).id and (candidate).business_id is null and not (
    (candidate).status<>'available' or (candidate).support_case_id is not null or (candidate).family_hold_case_id is not null
    or (candidate).account_type='split_parent' or (candidate).username='' or (candidate).password_cipher=''
    or coalesce((candidate).parent_stock_id=(original).id,false)
    or ((candidate).parent_stock_id is not null and (candidate).parent_stock_id is not distinct from (original).parent_stock_id)
    or lower((candidate).username)=lower((original).username)
    or (candidate).client_name<>'' or (candidate).client_whatsapp<>'' or (candidate).delivered_on is not null
    or (candidate).related_order_id<>'' or (candidate).protected_delivery_id is not null
    or exists(select 1 from public.stock_items child where child.parent_stock_id=(candidate).id)
    or exists(select 1 from public.stock_items parent where parent.id=(candidate).parent_stock_id and parent.family_hold_case_id is not null)
    or public.ma2_pricing_key((candidate).platform,(candidate).stock_kind,(candidate).duration_months)
      <>public.ma2_pricing_key((original).platform,(original).stock_kind,(original).duration_months)
    or coalesce(least(coalesce((candidate).provider_expires_on,
      (select parent.provider_expires_on from public.stock_items parent where parent.id=(candidate).parent_stock_id)),
      case when (candidate).starts_on_sale then (today+make_interval(months=>(candidate).duration_months))::date
        else (candidate).expires_on end),'-infinity'::date)<(original).expires_on
  );
$$;

create or replace function public.ma2_support_replacement_options(p_case uuid)
returns table(id uuid,label text,version timestamptz) language sql stable security invoker set search_path=public,pg_temp as $$
  select candidate.id,concat_ws(' · ',candidate.platform,nullif(candidate.profile_name,''),nullif(candidate.provider,''),
    'Cubre hasta '||coverage.until::text,right(candidate.id::text,6)),candidate.updated_at
  from public.ma2_ops_records report
  join public.stock_items original on original.id=report.support_stock_id and original.support_case_id=report.id
  cross join public.stock_items candidate
  left join public.stock_items parent on parent.id=candidate.parent_stock_id
  cross join lateral (select (now() at time zone 'America/Monterrey')::date as day) d
  cross join lateral (
    select least(coalesce(candidate.provider_expires_on,parent.provider_expires_on),
      case when candidate.starts_on_sale then (d.day+make_interval(months=>candidate.duration_months))::date
        else candidate.expires_on end) as until
  ) coverage
  where report.id=p_case and report.module='reports' and report.status<>'resolved' and report.archived_at is null
    and original.business_id is null and original.expires_on>=d.day
    and candidate.business_id is null and candidate.status='available'
    and public.ma2_support_replacement_eligible(candidate,original,d.day)
    and coverage.until>=original.expires_on
  order by coverage.until,candidate.id limit 100;
$$;

revoke all on function public.ma2_stock_still_working(uuid,timestamptz),
  public.ma2_manual_delivery_with_receipt(uuid,uuid,integer,uuid,timestamptz,text,text,bigint,date,text,text,text,uuid,uuid,integer),
  public.ma2_renew_stock_record_payment(uuid,timestamptz,date,uuid,uuid,bigint,date)
  from public,anon,authenticated;
grant execute on function public.ma2_stock_still_working(uuid,timestamptz),
  public.ma2_manual_delivery_with_receipt(uuid,uuid,integer,uuid,timestamptz,text,text,bigint,date,text,text,text,uuid,uuid,integer),
  public.ma2_renew_stock_record_payment(uuid,timestamptz,date,uuid,uuid,bigint,date)
  to service_role;

create function public.ma2_support_family_hold(p_case uuid,p_hold boolean)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  report public.ma2_ops_records;
  root_id uuid;
  current_case uuid;
begin
  select * into report from public.ma2_ops_records where id=p_case and module='reports'
    and support_stock_id is not null and archived_at is null for update;
  if not found or (p_hold and report.status='resolved') then raise exception 'Reporte no disponible.'; end if;
  select coalesce(parent_stock_id,id) into root_id from public.stock_items where id=report.support_stock_id and business_id is null;
  select family_hold_case_id into current_case from public.stock_items where id=root_id for update;
  if not found or not exists(select 1 from public.stock_items where parent_stock_id=root_id and business_id is null)
    then raise exception 'Esta cuenta no tiene perfiles compartidos.'; end if;
  if current_case is not null and current_case<>p_case then
    raise exception 'La falla general ya está vinculada a otro reporte del proveedor.';
  end if;
  if p_hold then
    if current_case=p_case then return; end if;
    update public.stock_items set family_hold_case_id=p_case,updated_at=clock_timestamp() where id=root_id;
    update public.stock_items set family_hold_case_id=p_case,status='review',updated_at=clock_timestamp()
      where business_id is null and parent_stock_id=root_id and status='available'
        and delivered_on is null and client_name='' and related_order_id='' and support_case_id is null;
  else
    if current_case is null then return; end if;
    update public.stock_items set family_hold_case_id=null,updated_at=clock_timestamp() where id=root_id;
    update public.stock_items set family_hold_case_id=null,
      status=case when id<>root_id and status='review' and support_case_id is null and delivered_on is null
        and client_name='' and related_order_id='' then 'available' else status end,updated_at=clock_timestamp()
      where business_id is null and parent_stock_id=root_id and family_hold_case_id=p_case;
  end if;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(root_id,null,case when p_hold then 'falla general confirmada' else 'bloqueo de venta retirado' end,p_case::text);
end $$;

create function public.ma2_support_customer_refund(
  p_case uuid,p_version integer,p_client uuid,p_cents bigint,p_refund uuid,p_payload text,p_document text
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  report public.ma2_ops_records;
  existing public.ma2_wallet_entries;
begin
  select * into report from public.ma2_ops_records where id=p_case and module='reports'
    and support_stock_id is not null and archived_at is null for update;
  if not found then raise exception 'Reporte no disponible.'; end if;
  select * into existing from public.ma2_wallet_entries where request_id=p_refund;
  if found then
    if report.status='resolved' and existing.client_id=p_client and existing.kind='refund' and existing.amount_cents=p_cents
      and existing.note='Saldo por garantía · '||p_case::text then return; end if;
    raise exception 'La venta ya tiene una compensación registrada.';
  end if;
  if report.status='resolved' or report.version<>p_version then raise exception 'El reporte cambió o ya fue resuelto.'; end if;
  perform public.ma2_wallet_post(p_client,p_cents,'refund','Saldo por garantía · '||p_case::text,p_refund);
  perform public.ma2_update_stock_support(p_case,p_version,p_payload,'failed','Saldo a favor del cliente otorgado',p_document);
end $$;

create function public.ma2_reactivate_stored_stock(
  p_id uuid,p_version timestamptz,p_email text,p_password text,p_provider text,p_months integer,
  p_day date,p_expiry date,p_panel_url text,p_panel_user text,p_panel_password text,
  p_receipt uuid,p_cost bigint,p_account uuid,p_document text
) returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  unit public.stock_items;
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  select * into unit from public.stock_items where id=p_id and business_id is null for update;
  if not found or unit.updated_at is distinct from p_version or unit.support_case_id is not null
     or unit.family_hold_case_id is not null or unit.parent_stock_id is not null or unit.account_type='split_parent'
     or exists(select 1 from public.stock_items where parent_stock_id=unit.id)
     or unit.status not in ('expired','review') then
    raise exception 'La cuenta cambió, tiene una incidencia o pertenece a un grupo de perfiles.';
  end if;
  if p_day is null or p_day>today or p_expiry is null or p_expiry<=today
     or p_months is null or p_months not between 1 and 36 or coalesce(trim(p_email),'')=''
     or coalesce(p_password,'')='' or p_cost is null or p_cost not between 0 and 100000000
     or (p_cost>0 and (p_account is null or p_receipt is null)) then
    raise exception 'Revisa las credenciales, el periodo y el costo de reactivación.';
  end if;
  perform public.ma2_review_stock(p_id,null,p_version,'verified_release',p_expiry,p_document,null);
  update public.stock_items set username=trim(p_email),password_cipher=p_password,provider=trim(p_provider),
    duration_months=p_months,provider_expires_on=p_expiry,provider_verified_on=null,expires_on=null,starts_on_sale=true,customer_duration_months=null,
    panel_url=p_panel_url,panel_username=p_panel_user,panel_password_cipher=p_panel_password,
    renewal_status='Reactivada',updated_at=clock_timestamp() where id=p_id;
  if p_cost>0 then
    insert into public.ma2_finance_moves(id,kind,account_id,amount_cents,occurred_on,category,note,reference,source_key)
      values(p_receipt,'expense',p_account,p_cost,p_day,'Reactivación de Stock',unit.platform,'','stock-reactivation:'||p_receipt::text);
  end if;
  insert into public.stock_history(stock_id,business_id,action,detail)
    values(p_id,null,'reactivada','Periodo desde '||p_day::text||' · Vencimiento '||p_expiry::text||
      ' · Costo de reactivación (centavos): '||p_cost::text);
end $$;

revoke all on function public.ma2_support_family_hold(uuid,boolean),
  public.ma2_support_customer_refund(uuid,integer,uuid,bigint,uuid,text,text),
  public.ma2_reactivate_stored_stock(uuid,timestamptz,text,text,text,integer,date,date,text,text,text,uuid,bigint,uuid,text)
  from public,anon,authenticated;
grant execute on function public.ma2_support_family_hold(uuid,boolean),
  public.ma2_support_customer_refund(uuid,integer,uuid,bigint,uuid,text,text),
  public.ma2_reactivate_stored_stock(uuid,timestamptz,text,text,text,integer,date,date,text,text,text,uuid,bigint,uuid,text)
  to service_role;
-- Preserve the exact account credentials of new closed sales before stock is reused.
alter table public.ma2_released_stock_sales add column if not exists stock_snapshot jsonb;

create function public.ma2_capture_released_stock()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  select jsonb_build_object('username',coalesce(nullif(parent.username,''),s.username),
    'password_cipher',coalesce(nullif(parent.password_cipher,''),s.password_cipher),'profile_name',s.profile_name,
    'profile_pin',s.profile_pin,'provider',coalesce(nullif(parent.provider,''),s.provider),
    'provider_expires_on',coalesce(s.provider_expires_on,parent.provider_expires_on),
    'acquired_on',coalesce(s.acquired_on,parent.acquired_on),'cost',s.cost,'customer_duration_months',s.customer_duration_months)
    into new.stock_snapshot
    from public.stock_items s left join public.stock_items parent on parent.id=s.parent_stock_id
    where s.id=new.stock_id and s.business_id is not distinct from new.business_id;
  return new;
end $$;
revoke all on function public.ma2_capture_released_stock() from public,anon,authenticated;
grant execute on function public.ma2_capture_released_stock() to service_role;
create trigger ma2_capture_released_stock before insert on public.ma2_released_stock_sales
  for each row execute function public.ma2_capture_released_stock();

-- The catalog reads sellable stock live with a compact aggregated payload.
create function public.ma2_stock_available_counts()
returns table(platform text,stock_kind text,duration_months integer,available bigint)
language sql stable security invoker set search_path=public,pg_temp as $$
  select s.platform,s.stock_kind,s.duration_months,count(*)
  from public.stock_items s left join public.stock_items parent on parent.id=s.parent_stock_id
  cross join lateral (select (now() at time zone 'America/Monterrey')::date as day) d
  where s.business_id is null and s.status='available' and s.account_type<>'split_parent'
    and s.username<>'' and s.password_cipher<>'' and s.support_case_id is null
    and s.family_hold_case_id is null and parent.family_hold_case_id is null
    and (s.expires_on is null or s.expires_on>=d.day)
    and coalesce(s.provider_expires_on,parent.provider_expires_on,d.day)>=d.day
    and not exists(select 1 from public.stock_items child where child.parent_stock_id=s.id)
  group by s.platform,s.stock_kind,s.duration_months;
$$;

create function public.ma2_guard_sellable_provider_stock()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  today date := (now() at time zone 'America/Monterrey')::date;
  parent_expiry date;
  parent_hold uuid;
begin
  if new.business_id is not null then return new; end if;
  if new.parent_stock_id is not null then
    select provider_expires_on,family_hold_case_id into parent_expiry,parent_hold
      from public.stock_items where id=new.parent_stock_id and business_id is null;
  end if;
  if old.status='available' and new.status='assigned' and
     (coalesce(new.provider_expires_on,parent_expiry,today)<today or new.family_hold_case_id is not null or parent_hold is not null) then
    raise exception 'Valida la disponibilidad del proveedor antes de entregar esta cuenta.';
  end if;
  if new.status='available' and old.status<>'available' then
    new.customer_duration_months:=null;
  end if;
  if new.status='available' and parent_hold is not null then
    new.status:='review';
    new.family_hold_case_id:=parent_hold;
  end if;
  return new;
end $$;
create trigger ma2_guard_sellable_provider_stock before update of status on public.stock_items
  for each row execute function public.ma2_guard_sellable_provider_stock();
revoke all on function public.ma2_stock_available_counts(),public.ma2_guard_sellable_provider_stock()
  from public,anon,authenticated;
grant execute on function public.ma2_stock_available_counts(),public.ma2_guard_sellable_provider_stock()
  to service_role;
notify pgrst,'reload schema';
