alter table public.ma2_ops_records
  add column finance_sale_kind text check (finance_sale_kind in ('combo'));

alter table public.ma2_finance_moves
  add column stock_purchase_for uuid;

create unique index ma2_finance_one_expense_per_stock_purchase
  on public.ma2_finance_moves(stock_purchase_for)
  where stock_purchase_for is not null and voided_at is null;

create or replace function public.ma2_assign_stock_combo_wallet(
  p_request uuid, p_client uuid, p_client_version integer, p_name text, p_phone text,
  p_title text, p_kind text, p_items jsonb, p_payload text, p_document text
)
returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  cents bigint;
  anchor uuid;
  day date := (now() at time zone 'America/Monterrey')::date;
begin
  select sum(round(item.price * 100)) into cents
    from jsonb_to_recordset(p_items) item(id uuid, price numeric);
  if cents is null or cents < 0 or cents > 100000000 then raise exception 'Importe del combo inválido'; end if;

  perform public.ma2_assign_stock_combo(p_request,p_client,p_client_version,p_name,p_phone,p_title,p_kind,p_items,p_payload,p_document);

  if p_kind = 'mixed' and cents > 0 then
    select item.id into anchor from jsonb_to_recordset(p_items) item(id uuid, price numeric)
      where item.price > 0 order by item.id limit 1;
    update public.ma2_ops_records set finance_sale_kind = 'combo', finance_sale_cents = cents,
      finance_sale_on = day, finance_sale_stock = anchor
      where id = p_request and finance_sale_cents is null;
  end if;
  return p_request;
end;
$$;

create function public.ma2_link_stock_purchase_expense(p_stock uuid, p_move uuid)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  stock public.stock_items;
  movement public.ma2_finance_moves;
begin
  select * into stock from public.stock_items where id = p_stock and business_id is null for update;
  if not found or stock.parent_stock_id is not null or stock.cost is null or stock.cost <= 0
    or stock.acquired_on is null then
    raise exception 'La adquisición no tiene un costo positivo verificable.';
  end if;
  if exists(select 1 from public.ma2_finance_moves where voided_at is null
    and (source_key = 'stock-cost:' || p_stock::text or stock_purchase_for = p_stock) and id <> p_move) then
    raise exception 'Esta compra ya tiene un egreso vinculado.';
  end if;
  select * into movement from public.ma2_finance_moves where id = p_move for update;
  if not found or movement.kind <> 'expense' or movement.voided_at is not null
    or movement.occurred_on is distinct from stock.acquired_on
    or movement.amount_cents is distinct from round(stock.cost * 100)::bigint
    or length(trim(movement.reference)) < 3
    or (movement.stock_purchase_for is not null and movement.stock_purchase_for <> p_stock)
    or (movement.source_key is not null and movement.source_key not like 'bank-mail:expense:%'
      and movement.source_key <> 'stock-cost:' || p_stock::text) then
    raise exception 'Selecciona un egreso vigente con referencia, fecha e importe coincidentes.';
  end if;
  update public.ma2_finance_moves set stock_purchase_for = p_stock where id = p_move;
end;
$$;

revoke execute on function public.ma2_link_stock_purchase_expense(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ma2_link_stock_purchase_expense(uuid,uuid) to service_role;
notify pgrst,'reload schema';
