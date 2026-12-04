begin;
do $$
declare
  client uuid := gen_random_uuid();
  prior uuid := gen_random_uuid();
  bundle uuid := gen_random_uuid();
  complete uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  gift uuid := gen_random_uuid();
  moment timestamptz := now();
  day date := (now() at time zone 'America/Monterrey')::date;
  units jsonb;
begin
  insert into ma2_ops_records values (client,'clients','Cliente de prueba','active','fixture');
  insert into stock_items(id,platform,account_type,stock_kind,status,username,password_cipher,client_whatsapp,
    updated_at,delivered_on,expires_on,sale_price,related_order_id,cost)
  values (complete,'QA Disney','Completa','complete','assigned','qa-a','fixture','528440000001',moment,day-1,day+30,50,prior::text,5),
    (profile,'QA ViX','Perfil','profile','available','qa-b','fixture','',moment,null,null,0,null,8);
  units := jsonb_build_array(
    jsonb_build_object('id',complete,'existing',true,'version',moment,'kind','complete','platform','QA Disney','months',1,'expires',day+30,'gift',false),
    jsonb_build_object('id',profile,'existing',true,'version',moment,'kind','profile','platform','QA ViX','months',12,'expires',day+364,'gift',false),
    jsonb_build_object('id',gift,'existing',false,'kind','profile','platform','QA Spotify','months',3,'expires',day+90,'username','qa-c',
      'password_cipher','fixture','profile_name','QA','gift',true)
  );
  perform ma2_register_combo_delivered(bundle,client,1,'Cliente de prueba','528440000001','QA paquete',day,18000,units,'fixture','test');
  perform ma2_register_combo_delivered(bundle,client,1,'Cliente de prueba','528440000001','QA paquete',day,18000,units,'fixture','test');
  if (select count(*) from ma2_ops_records where id=bundle and finance_sale_cents=13000 and combo_prior_links->>complete::text=prior::text)<>1 then
    raise exception 'El saldo por registrar debe ser el total menos la venta original';
  end if;
  if (select count(*) from stock_items where (id=profile and expires_on=day+364 and sale_price=130 and cost=8)
    or (id=gift and expires_on=day+90 and sale_price=0 and cost is null)
    or (id=complete and related_order_id=prior::text and sale_price=50 and cost=5))<>3 then
    raise exception 'El paquete debe conservar costos, regalos y vigencias individuales';
  end if;
  if (select count(*) from stock_history where stock_id in (complete,profile,gift))<>2 then
    raise exception 'Se volvió a modificar una entrega anterior o se duplicó el reintento';
  end if;
  if not exists(select 1 from ma2_historical_combo_choices('528440000001') where id=complete and already_delivered)
    or exists(select 1 from ma2_historical_combo_choices('528440000002') where id=complete) then
    raise exception 'Una entrega solo puede vincularse al comprador original';
  end if;
end;
$$;
rollback;
