-- Fixtures use invented IDs and noncustomer data.
create function fixture_uuid(n int) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
insert into ma2_ops_records(id,module,title,status,payload_cipher,price_tier,credit_mode)
values (fixture_uuid(1),'clients','Origin fixture','active','cipher1','retail','none'),
(fixture_uuid(2),'clients','Target fixture','active','cipher2','retail','none');
insert into ma2_ops_records(id,module,title,status,payload_cipher)
select fixture_uuid(n),case when n<15 then 'requests' else 'support' end,'Fixture','completed','old'||n from generate_series(11,16)n;
insert into stock_items(id,platform,account_type,stock_kind,username,password_cipher,client_name,client_whatsapp,status,
delivered_on,expires_on,provider_expires_on,cost,sale_price,related_order_id,protected_delivery_id)
select fixture_uuid(n),'Fixture','Completa','complete','synthetic','cipher','Origin fixture','525500000001','assigned',
current_date-1,current_date+28,current_date+30,20,50,fixture_uuid(n-20)::text,fixture_uuid(n-20) from generate_series(31,36)n;
insert into notification_log select fixture_uuid(n),'protected_delivery','sent','doc'||n,null from generate_series(11,16)n;
-- Unrelated tenant must not change.
insert into stock_items(id,business_id,client_whatsapp,client_name,status) values(fixture_uuid(99),fixture_uuid(98),'525500000001','Other tenant','assigned');
set role service_role;
do $$
declare snap jsonb; patches jsonb; stocks jsonb; docs jsonb; bad_docs jsonb; v timestamptz; msg text;
begin
 if has_function_privilege('anon','public.ma2_merge_main_clients(uuid,uuid,integer,integer,text,text,text,text,jsonb,jsonb,jsonb,jsonb,jsonb)','execute')
 or has_function_privilege('authenticated','public.ma2_reverse_main_delivery(uuid,timestamptz,uuid,integer,text,text,text)','execute') then raise exception 'Unauthorized grant';end if;
 select jsonb_agg(jsonb_build_object('id',id,'version',version)) into snap from ma2_ops_records;
 select jsonb_agg(jsonb_build_object('id',id,'version',version,'detail','new-'||payload_cipher)) into patches from ma2_ops_records where module<>'clients';
 select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into stocks from stock_items where business_id is null;
 select jsonb_agg(jsonb_build_object('id',id,'old',detail,'detail','new-'||detail) order by id) into docs from notification_log;
 bad_docs:=jsonb_set(docs,'{5,old}','"stale"'::jsonb);
 begin
  perform ma2_merge_main_clients(fixture_uuid(1),fixture_uuid(2),1,1,'525500000001','525500000002','525500000002','Target fixture',snap,patches,stocks,'[]',bad_docs);
  raise exception 'Expected stale document rejection';
 exception when others then get stacked diagnostics msg=message_text;if msg<>'Un documento cambió.' then raise;end if; end;
 if exists(select 1 from notification_log where detail like 'new-%') then raise exception 'Partial transaction';end if;
 perform ma2_merge_main_clients(fixture_uuid(1),fixture_uuid(2),1,1,'525500000001','525500000002','525500000002','Target fixture',snap,patches,stocks,'[]',docs);
 if (select count(*) from stock_items where client_whatsapp='525500000002' and business_id is null)<>6
 or (select count(*) from notification_log where detail like 'new-%')<>6
 or (select count(*) from ma2_ops_records where payload_cipher like 'new-%')<>6
 or (select archived_at from ma2_ops_records where id=fixture_uuid(1)) is null
 or (select client_name from stock_items where id=fixture_uuid(99))<>'Other tenant'
 then raise exception 'Merge lost fixture data';end if;
 select updated_at into v from stock_items where id=fixture_uuid(31);
 perform ma2_reverse_main_delivery(fixture_uuid(31),v,fixture_uuid(11),2,'new-doc11','revoked-fixture','retained-request');
 if not exists(select 1 from stock_items where id=fixture_uuid(31) and status='available' and cost=20 and expires_on=provider_expires_on and protected_delivery_id is null)
 or not exists(select 1 from ma2_released_stock_sales where stock_id=fixture_uuid(31) and cost=20 and sale_price=50)
 or not exists(select 1 from notification_log where id=fixture_uuid(11) and status='revoked')
 or not exists(select 1 from ma2_ops_records where id=fixture_uuid(11) and status='completed')
 then raise exception 'Reverse lost fixture data';end if;
 begin
  perform ma2_reverse_main_delivery(fixture_uuid(31),v,fixture_uuid(11),2,'new-doc11','revoked-fixture','retained-request');
  raise exception 'Expected repeated reversal rejection';
 exception when others then get stacked diagnostics msg=message_text;if msg not like 'La cuenta no puede revertirse:%' then raise;end if; end;
 if (select count(*) from ma2_released_stock_sales where stock_id=fixture_uuid(31))<>1 then raise exception 'Duplicate history'; end if;
 raise notice 'PASS: grants, transactional rollback, six stock/records/documents, tenant isolation, reverse, retained sale and duplicate protection';
end $$;
reset role;
