begin;
do $$
declare
  client uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  complete uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  move uuid := gen_random_uuid();
  v timestamptz := now();
  today date := (now() at time zone 'America/Monterrey')::date;
  items jsonb;
begin
  insert into public.ma2_ops_records(id,module,title,status,payload_cipher)
  values(client,'clients','QA cliente','active','fixture');
  insert into public.stock_items(id,platform,stock_kind,account_type,status,username,password_cipher,updated_at,provider_expires_on,acquired_on,cost)
  values (profile,'QA perfil','profile','Perfil','available','fixture','fixture',v,today+31,today,null),
    (complete,'QA completa','complete','Completa','available','fixture','fixture',v,today+100,today,40);

  items := jsonb_build_array(
    jsonb_build_object('id',profile,'version',v,'price',0,'gift',true),
    jsonb_build_object('id',complete,'version',v,'price',90)
  );
  perform public.ma2_assign_stock_combo_wallet(receipt,client,1,'QA cliente','','Combo QA','mixed',items,'fixture',null);
  perform public.ma2_assign_stock_combo_wallet(receipt,client,1,'QA cliente','','Combo QA','mixed',items,'fixture',null);
  if (select count(*) from public.ma2_ops_records where id=receipt and finance_sale_kind='combo'
    and finance_sale_cents=9000 and finance_sale_stock=complete and finance_sale_on=today)<>1 then
    raise exception 'El combo necesita un único folio con su total';
  end if;
  insert into public.ma2_finance_accounts(id,name,opening_cents) values(account,account::text,10000);
  insert into public.ma2_finance_moves(id,account_id,kind,occurred_on,amount_cents,category,reference,source_key)
    values(move,account,'expense',today,4000,'Inventario','Pago de prueba','bank-mail:expense:qa');
  perform public.ma2_link_stock_purchase_expense(complete,move);
  perform public.ma2_link_stock_purchase_expense(complete,move);
  if (select count(*) from public.ma2_finance_moves where id=move and stock_purchase_for=complete
    and amount_cents=4000 and source_key='bank-mail:expense:qa')<>1 then
    raise exception 'El egreso original debe conservar su importe y evidencia';
  end if;
  begin
    perform public.ma2_link_stock_purchase_expense(profile,move);
    raise exception using errcode='ZX001',message='Se vinculó un costo sin confirmar';
  exception when raise_exception then null;
  end;
end;
$$;
rollback;
