alter table public.martgor_shop_finance_moves add column if not exists source_key text;

create unique index if not exists shop_finance_move_source_unique
  on public.martgor_shop_finance_moves(business_id, source_key);

create or replace function public.martgor_reconcile_shop_stock_expense(
  p_business uuid, p_stock uuid, p_account uuid, p_expected bigint, p_paid_on date, p_reference text
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  stock public.stock_items;
  entry public.martgor_shop_finance_moves;
  source text := 'stock-cost:' || p_stock::text;
  receipt text := trim(p_reference);
  matches uuid[];
begin
  if p_business is null or p_stock is null or p_account is null or p_expected is null or
     p_expected not between 1 and 100000000 or p_paid_on is null or
     p_paid_on > (now() at time zone 'America/Monterrey')::date or
     receipt is null or char_length(receipt) not between 3 and 200 then
    raise exception 'Confirma una cuenta, la fecha real de pago y su referencia.';
  end if;

  select * into stock from public.stock_items
    where id=p_stock and business_id=p_business and parent_stock_id is null for update;
  if not found or stock.cost is null or stock.acquired_on is null or round(stock.cost * 100) <> p_expected then
    raise exception 'La compra cambió o no está disponible en esta tienda.';
  end if;
  if not exists(select 1 from public.martgor_shop_finance_accounts where business_id=p_business and id=p_account) then
    raise exception 'Selecciona una cuenta de la tienda.';
  end if;

  select * into entry from public.martgor_shop_finance_moves
    where business_id=p_business and source_key=source for update;
  if found then
    if entry.voided_at is null and entry.account_id=p_account and entry.occurred_on=p_paid_on and
       entry.amount_cents=p_expected and lower(trim(entry.reference))=lower(receipt) then return entry.id; end if;
    raise exception 'Esta compra ya tiene un movimiento vinculado. Consulta su historial.';
  end if;

  -- Identical proof for a shop must not be consumed by two stock items concurrently.
  perform pg_advisory_xact_lock(hashtextextended(p_business::text || ':' || lower(receipt), 0));
  select array_agg(id) into matches from public.martgor_shop_finance_moves
    where business_id=p_business and kind='expense' and lower(trim(reference))=lower(receipt)
      and voided_at is null;
  if coalesce(cardinality(matches), 0) > 1 then
    raise exception 'Hay varios movimientos con esa referencia. Revisa el historial.';
  elsif cardinality(matches) = 1 then
    update public.martgor_shop_finance_moves set source_key=source
      where business_id=p_business and id=matches[1] and source_key is null and voided_at is null
        and account_id=p_account and occurred_on=p_paid_on and amount_cents=p_expected
      returning id into entry.id;
    if not found then
      raise exception 'La referencia ya está registrada. Revisa la cuenta, fecha e importe del movimiento.';
    end if;
    return entry.id;
  end if;

  insert into public.martgor_shop_finance_moves
    (business_id,id,kind,account_id,amount_cents,occurred_on,category,note,reference,source_key)
    values(p_business,gen_random_uuid(),'expense',p_account,p_expected,p_paid_on,'Compra de stock',stock.platform,receipt,source)
    returning id into entry.id;
  return entry.id;
end
$$;

revoke execute on function public.martgor_reconcile_shop_stock_expense(uuid,uuid,uuid,bigint,date,text)
  from public, anon, authenticated;
grant execute on function public.martgor_reconcile_shop_stock_expense(uuid,uuid,uuid,bigint,date,text)
  to service_role;
