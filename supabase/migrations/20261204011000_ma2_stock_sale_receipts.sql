alter table public.ma2_ops_records
  add column finance_sale_cents bigint check (finance_sale_cents > 0),
  add column finance_sale_on date,
  add column finance_sale_stock uuid,
  add column finance_credit_at timestamptz;

alter table public.ma2_finance_moves
  add column sale_payment_for uuid references public.ma2_ops_records(id);

create index ma2_finance_moves_sale_payment_idx
  on public.ma2_finance_moves(sale_payment_for) where sale_payment_for is not null;

create function public.ma2_review_stock_sale_payment(
  p_sale uuid, p_stock uuid, p_price bigint, p_day date, p_move uuid, p_credit boolean
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  sale public.ma2_ops_records;
  payment public.ma2_finance_moves;
  legacy_source text := 'direct-sale:' || p_stock::text || ':' || p_day::text;
begin
  if p_stock is null or p_price is null or p_price not between 1 and 100000000 or
     p_day is null or p_day > (now() at time zone 'America/Monterrey')::date or
     (p_move is null and p_credit is null) then
    raise exception 'Indica una venta y confirma el crédito o el cobro.';
  end if;

  select * into sale from public.ma2_ops_records
    where id=p_sale and module='requests' and status='completed' and archived_at is null for update;
  if not found or exists(select 1 from public.ma2_wallet_entries where request_id=p_sale)
     or exists(select 1 from public.ma2_customer_orders where id=p_sale)
     or exists(select 1 from public.ma2_finance_moves where source_key=legacy_source and voided_at is null) then
    raise exception 'La venta ya tiene otra forma de cobro o no está disponible.';
  end if;

  if sale.finance_sale_cents is null then
    -- Hold the inventory row while validating the current or archived delivery.
    perform 1 from public.stock_items where id=p_stock and business_id is null for update;
    if not exists(select 1 from public.stock_items
      where id=p_stock and business_id is null and related_order_id=p_sale::text
        and protected_delivery_id=p_sale and delivered_on=p_day and round(sale_price*100)=p_price)
      and not exists(select 1 from public.ma2_released_stock_sales
      where stock_id=p_stock and business_id is null and related_order_id=p_sale::text
        and delivered_on=p_day and round(sale_price*100)=p_price) then
      raise exception 'El folio, fecha o importe no coinciden con una venta de MA².';
    end if;
  elsif sale.finance_sale_cents is distinct from p_price or sale.finance_sale_on is distinct from p_day
    or sale.finance_sale_stock is distinct from p_stock then
    raise exception 'La venta cambió. Actualiza y revisa el importe original.';
  end if;

  if p_move is not null then
    select * into payment from public.ma2_finance_moves where id=p_move for update;
    if not found or payment.kind<>'income' or payment.voided_at is not null
      or payment.occurred_on<p_day or length(trim(payment.reference))<3
      or (payment.sale_payment_for is distinct from p_sale and
          (payment.sale_payment_for is not null or payment.source_key is not null)) then
      raise exception 'Selecciona un ingreso vigente con referencia, disponible para esta venta.';
    end if;

    if payment.sale_payment_for is distinct from p_sale then
      if payment.amount_cents + coalesce((select sum(amount_cents)
        from public.ma2_finance_moves where sale_payment_for=p_sale and voided_at is null), 0) > p_price then
        raise exception 'El cobro supera el saldo pendiente de la venta.';
      end if;
      update public.ma2_finance_moves set sale_payment_for=p_sale where id=p_move;
    end if;
  end if;

  update public.ma2_ops_records set finance_sale_cents=p_price, finance_sale_on=p_day, finance_sale_stock=p_stock,
    finance_credit_at=case when p_credit is true then coalesce(finance_credit_at,now())
      when p_credit is false then null else finance_credit_at end
    where id=p_sale;
end
$$;

revoke execute on function public.ma2_review_stock_sale_payment(uuid,uuid,bigint,date,uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.ma2_review_stock_sale_payment(uuid,uuid,bigint,date,uuid,boolean)
  to service_role;
notify pgrst, 'reload schema';
