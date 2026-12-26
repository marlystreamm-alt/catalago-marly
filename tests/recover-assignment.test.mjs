import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
test('atomic cancellation, isolated profiles, preserved history, stale and shared access rejected',async()=>{
 const db=new PGlite();
 try{
 const sql=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table stock_items(id uuid primary key,business_id uuid,updated_at timestamptz,status text,delivered_on date,support_case_id uuid,account_type text,renewal_status text,parent_stock_id uuid,username text,password_cipher text,provider_expires_on date,protected_delivery_id uuid,related_order_id text,expires_on date,platform text,stock_kind text,client_name text,client_whatsapp text,sale_price numeric,cost numeric,starts_on_sale boolean,renewal_notified_at timestamptz);
 create table ma2_released_stock_sales(stock_id uuid,business_id uuid,platform text,account_type text,stock_kind text,parent_stock_id uuid,client_name text,client_whatsapp text,delivered_on date,expires_on date,sale_price numeric,cost numeric,related_order_id text);
 create table stock_history(stock_id uuid,business_id uuid,action text,detail text);
 create table notification_log(id uuid,channel text,status text,detail text,delivery_business_id uuid);
 create table cyberdocs_orders(id uuid,stock_item_id uuid,notification_order_id uuid,protected_delivery_id uuid,expires_on date,renewal_status text,updated_at timestamptz);
 create table ma2_customer_orders(id uuid,stock_id uuid,business_id uuid,expires_on date);
 insert into stock_items(id,updated_at,status,delivered_on,username,password_cipher,provider_expires_on,expires_on,client_name,cost,sale_price,related_order_id,parent_stock_id)
 select md5(i::text)::uuid,'2026-01-01','assigned',current_date,'user','cipher',current_date+20,current_date+5,'name',14,35,md5('combo')::uuid::text,md5('parent')::uuid from generate_series(1,2)i;
 insert into stock_items(id,account_type) values(md5('parent')::uuid,'split_parent');
 update stock_items set protected_delivery_id=md5('doc')::uuid where status='assigned';
 insert into notification_log values(md5('doc')::uuid,'protected_delivery','active','old',null);
 insert into ma2_customer_orders select md5('combo')::uuid,id,null,expires_on from stock_items where status='assigned';`);
 await db.exec(sql('20261204043000_ma2_validity_actions').split('create or replace function public.ma2_release_renewed')[0]);
 await db.exec(sql('20261225235900_recover_assignment'));
 const run=()=>db.query("select ma2_cancel_assignment(md5('1')::uuid,'2026-01-01','revoked','old')");
 await assert.rejects(run(),/compartido/);
 await db.exec("update stock_items set protected_delivery_id=null where id=md5('2')::uuid");
 await db.exec("alter table cyberdocs_orders add renewal_notification_order_id uuid, add renewal_alerted_for date; create table orders(id uuid,status text,attended_at timestamptz)");
 const renewal=sql("20261204006000_unify_stock_outcomes").split("create function public.ma2_confirm_stock_renewal")[1].split("end $$;")[0];
 await db.exec("create function public.ma2_confirm_stock_renewal"+renewal+"end $$;");
 await db.query("select ma2_confirm_stock_renewal(md5('2')::uuid,null,'2026-01-01',current_date+45)");
 await run();await assert.rejects(run(),/recuperable/);
 const count=async q=>(await db.query('select count(*) n from '+q)).rows[0].n;
 assert.equal(await count("stock_items where status='available' and password_cipher='cipher' and cost=14 and client_name=''"),1);
 assert.equal(await count("stock_items where status='assigned' and client_name='name' and renewal_status='Renovado' and expires_on=current_date+45"),1);
 assert.equal(await count("ma2_customer_orders where expires_on>current_date"),1);
 assert.equal(await count("ma2_released_stock_sales where sale_price=35 and cost=14"),1);
 assert.equal(await count("notification_log where status='revoked'"),1);
 }finally{await db.close()}
});
