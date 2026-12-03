create table public.ma2_pos_registers (
  business_id uuid primary key references public.menu_businesses(id),
  cash_account_id uuid not null,
  transfer_account_id uuid,
  card_account_id uuid,
  foreign key (business_id, cash_account_id) references public.martgor_shop_finance_accounts(business_id, id),
  foreign key (business_id, transfer_account_id) references public.martgor_shop_finance_accounts(business_id, id),
  foreign key (business_id, card_account_id) references public.martgor_shop_finance_accounts(business_id, id)
);

create table public.ma2_pos_products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.ma2_pos_registers(business_id),
  name text not null check (length(trim(name)) between 1 and 100),
  price_cents integer not null check (price_cents between 1 and 100000000),
  stock integer check (stock >= 0)
);

create table public.ma2_pos_shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.ma2_pos_registers(business_id),
  opening_cents integer not null check (opening_cents >= 0),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  counted_cents integer check (counted_cents >= 0),
  unique (business_id, id)
);
create unique index ma2_pos_one_open_shift on public.ma2_pos_shifts(business_id) where closed_at is null;

create table public.ma2_pos_sales (
  id uuid not null,
  business_id uuid not null,
  shift_id uuid not null,
  method text not null check (method in ('cash', 'transfer', 'card')),
  total_cents bigint not null check (total_cents > 0),
  lines jsonb not null,
  created_at timestamptz not null default now(),
  primary key (business_id, id),
  foreign key (business_id, shift_id) references public.ma2_pos_shifts(business_id, id)
);
create index ma2_pos_sales_shift on public.ma2_pos_sales(shift_id, created_at desc);

alter table public.ma2_pos_registers enable row level security;
alter table public.ma2_pos_products enable row level security;
alter table public.ma2_pos_shifts enable row level security;
alter table public.ma2_pos_sales enable row level security;
revoke all on public.ma2_pos_registers, public.ma2_pos_products, public.ma2_pos_shifts, public.ma2_pos_sales from public, anon, authenticated;
grant select, insert, update on public.ma2_pos_registers, public.ma2_pos_products, public.ma2_pos_shifts, public.ma2_pos_sales to service_role;

create function public.ma2_pos_checkout(
  p_business uuid, p_shift uuid, p_request uuid, p_method text, p_cart jsonb
) returns public.ma2_pos_sales language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_shift public.ma2_pos_shifts;
  v_sale public.ma2_pos_sales;
  v_product public.ma2_pos_products;
  v_account uuid;
  v_name text;
  v_line record;
  v_total bigint := 0;
  v_lines jsonb := '[]';
begin
  select * into strict v_shift from public.ma2_pos_shifts
    where id = p_shift and business_id = p_business for update;
  select * into v_sale from public.ma2_pos_sales where business_id = p_business and id = p_request and shift_id = p_shift;
  if found then return v_sale; end if;
  if v_shift.closed_at is not null then raise exception 'El turno ya está cerrado'; end if;

  select b.name, case p_method
    when 'cash' then r.cash_account_id
    when 'transfer' then r.transfer_account_id
    when 'card' then r.card_account_id
  end into v_name, v_account
  from public.ma2_pos_registers r join public.menu_businesses b on b.id = r.business_id
  where b.id = p_business and b.active and not b.access_suspended and b.slug <> 'ma2'
    and (b.expires_on is null or b.expires_on >= (now() at time zone 'America/Monterrey')::date)
    and coalesce(b.features->>'finance','true') <> 'false';
  if v_account is null then raise exception 'Forma de pago no configurada'; end if;

  if jsonb_typeof(p_cart) is distinct from 'array' or jsonb_array_length(p_cart) not between 1 and 100 then
    raise exception 'Revisa los productos de la venta';
  end if;
  for v_line in
    select l.id, sum(l.quantity) as quantity, min(l.price_cents) as min_price, max(l.price_cents) as max_price
    from jsonb_to_recordset(p_cart) as l(id uuid, quantity integer, price_cents integer)
    group by l.id order by l.id
  loop
    select * into v_product from public.ma2_pos_products
      where id = v_line.id and business_id = p_business for update;
    if not found then raise exception 'Producto no disponible'; end if;
    if v_line.quantity is null or v_line.quantity not between 1 and 999 then
      raise exception 'Cantidad inválida';
    end if;
    if v_product.price_cents is distinct from v_line.min_price or v_product.price_cents is distinct from v_line.max_price then
      raise exception 'El precio cambió. Actualiza Caja y revisa la venta';
    end if;
    if v_product.stock is not null then
      if v_product.stock < v_line.quantity then raise exception 'Existencias insuficientes'; end if;
      update public.ma2_pos_products set stock = stock - v_line.quantity where id = v_product.id;
    end if;
    v_total := v_total + v_product.price_cents * v_line.quantity;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'id', v_product.id, 'name', v_product.name, 'quantity', v_line.quantity, 'price_cents', v_product.price_cents
    ));
  end loop;

  insert into public.ma2_pos_sales (id, business_id, shift_id, method, lines, total_cents)
    values (p_request, p_business, p_shift, p_method, v_lines, v_total) returning * into v_sale;
  insert into public.martgor_shop_finance_moves (business_id, id, kind, account_id, amount_cents, occurred_on, category, note, reference)
    values (p_business, p_request, 'income', v_account, v_total, (v_sale.created_at at time zone 'America/Monterrey')::date,
      'Venta de mostrador', v_name, 'Caja: ' || p_request::text);
  return v_sale;
end;
$$;
revoke execute on function public.ma2_pos_checkout(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.ma2_pos_checkout(uuid, uuid, uuid, text, jsonb) to service_role;

create function public.ma2_pos_shift_totals(p_business uuid, p_shift uuid)
returns table(method text, total_cents bigint) language sql stable security invoker set search_path = public, pg_temp as $$
  select s.method, sum(s.total_cents)::bigint from public.ma2_pos_sales s
  where s.business_id = p_business and s.shift_id = p_shift group by s.method;
$$;
revoke execute on function public.ma2_pos_shift_totals(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ma2_pos_shift_totals(uuid, uuid) to service_role;

create function public.martgor_guard_pos_finance_void()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.voided_at is distinct from old.voided_at and exists (
    select 1 from public.ma2_pos_sales where business_id = old.business_id and id = old.id
  ) then
    raise exception 'La venta de Caja debe corregirse junto con su ticket y existencias';
  end if;
  return new;
end;
$$;
revoke execute on function public.martgor_guard_pos_finance_void() from public, anon, authenticated;
grant execute on function public.martgor_guard_pos_finance_void() to service_role;

create trigger martgor_guard_pos_finance_void before update of voided_at
on public.martgor_shop_finance_moves for each row execute function public.martgor_guard_pos_finance_void();
