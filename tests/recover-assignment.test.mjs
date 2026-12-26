import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
test('atomic cancellation, isolated profiles, preserved history, stale and shared access rejected',async()=>{
 const db=new PGlite();
 try{
 const sql=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table stock_items(id uuid primary key,business_id uuid,updated_at timestamptz,status text,delivered_on date,support_case_id uuid,family_hold_case_id uuid,account_type text,renewal_status text,parent_stock_id uuid,username text,password_cipher text,provider_expires_on date,protected_delivery_id uuid,related_order_id text,expires_on date,platform text,stock_kind text,client_name text,client_whatsapp text,sale_price numeric,cost numeric,starts_on_sale boolean,renewal_notified_at timestamptz);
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
 await db.exec(sql('20261204043000_ma2_validity_actions').split('create function public.ma2_renew_stock_with_payment')[0]);
 await db.exec(sql('20261204103000_ma2_profile_recovery').split('create function public.ma2_restore_complete_stock')[0]);
 await db.exec(sql('20261225235900_recover_assignment'));
 const run=()=>db.query("select ma2_cancel_assignment(md5('1')::uuid,'2026-01-01','revoked','old')");
 await assert.rejects(run(),/compartido/);
 await db.exec(`begin;
 update stock_items set related_order_id=protected_delivery_id::text where status='assigned';
 update stock_items set platform='Paramount',stock_kind='profile' where id=md5('1')::uuid;
 update stock_items set renewal_status='Renovado' where id=md5('2')::uuid;
 savepoint initial;`);
 const shared=(confirmed=false)=>db.query(`select ma2_cancel_assignment(md5('1')::uuid,'2026-01-01','partial','old',
  jsonb_build_object(md5('1')::uuid::text,'2026-01-01',md5('2')::uuid::text,'2026-01-01'),$1)`,[confirmed]);
 await assert.rejects(shared(),/Paramount/);
 await db.exec("rollback to initial");
 const snapshot=async table=>(await db.query('select * from '+table)).rows;
 const doc=async()=> (await snapshot('notification_log'))[0];
 assert.equal((await doc()).detail,'old');
 assert.deepEqual(await snapshot('ma2_released_stock_sales'),[]);
 await db.exec("savepoint matched");
 await db.exec("update stock_items set family_hold_case_id=md5('case')::uuid where id=md5('parent')::uuid");
 await assert.rejects(shared(true),/principal/);
 await db.exec("rollback to matched");
 await db.exec("update stock_items set family_hold_case_id=md5('case')::uuid where id=md5('1')::uuid");
 await assert.rejects(shared(true),/recuperable/);
 await db.exec("rollback to matched");
 await db.exec("update stock_items set updated_at=now() where id=md5('2')::uuid");
 await assert.rejects(shared(true),/modificado/);
 await db.exec("rollback to matched");
 await db.exec("update stock_items set client_name='different' where id=md5('2')::uuid");
 await assert.rejects(shared(true),/modificado/);
 await db.exec("rollback to matched");
 const other="stock_items where id=md5('2')::uuid";
 const sibling=await snapshot(other);
 const orders=await snapshot("ma2_customer_orders");
 await shared(true);
 assert.deepEqual(await snapshot(other),sibling);
 assert.deepEqual(await snapshot("ma2_customer_orders"),orders);
 assert.equal((await doc()).status,'active');
 assert.equal((await doc()).detail,'partial');
 assert.ok((await doc()).recovery_revision);
 assert.equal((await db.query("update notification_log set detail='old' where recovery_revision is null returning id")).rows.length,0);
 assert.equal((await snapshot('ma2_released_stock_sales'))[0].sale_price,'35');
 assert.equal((await snapshot('stock_history')).length,2);
 await db.query("select ma2_cancel_assignment(md5('2')::uuid,'2026-01-01','final','partial')");
 assert.equal((await doc()).status,'revoked');
 assert.equal((await snapshot('ma2_released_stock_sales')).length,2);
 await db.exec("rollback");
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

import {removeComboMember} from '../src/lib/stock/combo-block.ts';
const unit={id:'a',platform:'Demo',accountType:'Perfil',username:'user',password:'pass',profileName:'A',profilePin:'1234',clientName:'test',clientWhatsapp:'000',relatedOrderId:'doc',protectedDeliveryId:'doc'};
const second={...unit,id:'b',profileName:'B',profilePin:'5678'};
const kept='Demo · Perfil · Obsequio\nUsuario: user\nContraseña: pass\nPerfil: B\nPIN: 5678\nVencimiento: 23/12/2099';
const original={id:'doc',status:'active',client:'test',whatsapp:'000',images:[],token:'token',accessPassword:'secret',viewCount:3,history:[{kind:'created',detail:'Combo desde inventario'}],notes:kept+'\n\nDemo · Perfil\nUsuario: user\nContraseña: pass\nPerfil: A\nPIN: 1234'};
test('redacts only the selected profile regardless of order and preserves link and limits',()=>{
 const next=removeComboMember(original,[unit,second],'a');
 assert.equal(next.notes,kept);
 for(const k of ['token','accessPassword','viewCount','status'])assert.equal(next[k],original[k]);
 assert.deepEqual(next.history.slice(0,-1),original.history);
});
test('ambiguous, mixed, modified and incomplete documents fail closed',()=>{
 for(const change of [{clientName:'other'},{businessId:'other'},{profileName:'A',profilePin:'1234'},{password:'other'},{protectedDeliveryId:'other'}])
  assert.throws(()=>removeComboMember(original,[unit,{...second,...change}],'a'));
 for(const change of [{images:['x']},{notes:original.notes+'\nextra'},{history:[]},{status:'revoked'}])
  assert.throws(()=>removeComboMember({...original,...change},[unit,second],'a'));
});
