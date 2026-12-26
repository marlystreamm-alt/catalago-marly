-- All data below are fictitious. No production connection.
insert into public.ma2_ops_records(id,module,title,status,payload_cipher,price_tier)
values
('00000000-0000-4000-8000-000000000001','clients','QA Existing','active','fake','retail'),
('00000000-0000-4000-8000-000000000002','clients','QA Target','active','fake','reseller'),
('00000000-0000-4000-8000-000000000003','clients','QA Other','active','fake','retail'),
('00000000-0000-4000-8000-000000000004','clients','QA Inactive','inactive','fake','retail'),
('00000000-0000-4000-8000-000000000005','clients','QA Collision','active','fake','retail'),
('00000000-0000-4000-8000-000000000006','clients','QA Version','active','fake','retail');
insert into public.ma2_customer_accounts(id,client_id,email,password_hash,salt)
values('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000001','existing@example.invalid',repeat('a',64),repeat('a',32));
insert into public.ma2_customer_sessions(token_hash,account_id,expires_at)
values('fixture-preexisting-session','00000000-0000-4000-8000-000000000101',now()+interval '1 day');
insert into public.stock_items values ('00000000-0000-4000-8000-000000000801');
insert into public.ma2_customer_orders(id,client_id,stock_id,amount_cents,title,detail)
values('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000801',3000,'QA Prior purchase','{}');
insert into public.ma2_wallet_entries(client_id,amount_cents,kind,note,request_id)
values ('00000000-0000-4000-8000-000000000002',10000,'recharge','Synthetic original payment','00000000-0000-4000-8000-000000000900'),
('00000000-0000-4000-8000-000000000002',-3000,'purchase','Synthetic prior order','00000000-0000-4000-8000-000000000901');
