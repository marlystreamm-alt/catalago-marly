begin;
do $$
declare
  sale_a uuid := gen_random_uuid();
  sale_b uuid := gen_random_uuid();
  stock_a uuid := gen_random_uuid();
  stock_b uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  final_payment uuid := gen_random_uuid();
  extra uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Monterrey')::date;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
    values (sale_a,'requests','QA venta A','completed','fixture'),
           (sale_b,'requests','QA venta B','completed','fixture');
  insert into public.stock_items(id,platform,related_order_id,protected_delivery_id,delivered_on,sale_price)
    values (stock_a,'QA A',sale_a::text,sale_a,today-2,100),(stock_b,'QA B',sale_b::text,sale_b,today-2,100);
  insert into public.ma2_finance_accounts(id,name,opening_cents) values(account,'QA stock payments '||account,0);
  insert into public.ma2_finance_moves(id,kind,account_id,amount_cents,occurred_on,category,reference)
    values(part,'income',account,3500,today-3,'QA anticipo','folio-a1'),
          (final_payment,'income',account,6500,today,'QA ingreso','folio-a2'),
          (extra,'income',account,2000,today,'QA ingreso','folio-a3');

  perform public.ma2_review_stock_sale_payment(sale_a,stock_a,10000,today-2,null,true);
  if not exists(select 1 from public.ma2_ops_records where id=sale_a and finance_credit_at is not null)
    or exists(select 1 from public.ma2_finance_moves where sale_payment_for=sale_a) then
    raise exception 'Marcar crédito creó un ingreso.';
  end if;

  perform public.ma2_review_stock_sale_payment(sale_a,stock_a,10000,today-2,part,null);
  perform public.ma2_review_stock_sale_payment(sale_a,stock_a,10000,today-2,part,null);
  if (select count(*) from public.ma2_finance_moves where account_id=account) <> 3
    or not exists(select 1 from public.ma2_finance_moves where id=part and sale_payment_for=sale_a and
        amount_cents=3500 and occurred_on=today-3 and reference='folio-a1') then
    raise exception 'El enlace cambió o duplicó el movimiento.';
  end if;

  begin
    perform public.ma2_review_stock_sale_payment(sale_b,stock_b,10000,today-2,part,null);
    raise exception 'Un pago se usó en dos ventas.' using errcode='XX000';
  exception when raise_exception then null; end;

  insert into public.ma2_released_stock_sales
    (stock_id,platform,account_type,stock_kind,client_name,client_whatsapp,delivered_on,sale_price,cost,related_order_id)
    values(stock_a,'QA A','Completa','complete','QA','',today-2,100,25,sale_a::text);
  update public.stock_items set related_order_id='',protected_delivery_id=null,delivered_on=null
    where id=stock_a;
  perform public.ma2_review_stock_sale_payment(sale_a,stock_a,10000,today-2,final_payment,null);
  begin
    perform public.ma2_review_stock_sale_payment(sale_a,stock_a,10000,today-2,extra,null);
    raise exception 'Se aceptó sobrepago.' using errcode='XX000';
  exception when raise_exception then null; end;
  begin
    perform public.ma2_review_stock_sale_payment(sale_b,stock_a,10000,today-2,null,true);
    raise exception 'Se aceptó un folio de otra entrega.' using errcode='XX000';
  exception when raise_exception then null; end;

  update public.ma2_finance_moves set voided_at=now() where id=part;
  perform public.ma2_review_stock_sale_payment(sale_a,stock_a,10000,today-2,extra,null);
  if not exists(select 1 from public.ma2_finance_moves where id=part and sale_payment_for=sale_a and voided_at is not null)
    or (select sum(amount_cents) from public.ma2_finance_moves where sale_payment_for=sale_a and voided_at is null)<>8500 then
    raise exception 'La anulación perdió trazabilidad o no liberó saldo por cobrar.';
  end if;

  if has_function_privilege('anon','public.ma2_review_stock_sale_payment(uuid,uuid,bigint,date,uuid,boolean)','EXECUTE')
     or has_function_privilege('authenticated','public.ma2_review_stock_sale_payment(uuid,uuid,bigint,date,uuid,boolean)','EXECUTE')
     or not has_function_privilege('service_role','public.ma2_review_stock_sale_payment(uuid,uuid,bigint,date,uuid,boolean)','EXECUTE') then
    raise exception 'Los permisos no corresponden al servicio.';
  end if;
end
$$;
rollback;
