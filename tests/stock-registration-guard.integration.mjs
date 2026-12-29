/**
 * Isolated PostgreSQL fixture only. Install pg separately and create a fresh
 * disposable PostgreSQL server on 127.0.0.1:55484 with the fixture credentials.
 * Never point this test at a real database.
 */
import { Client } from 'pg';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
if(process.env.MA2_STOCK_FIXTURE!=='1') throw new Error('Explicit disposable fixture required');
const connect=async()=>{const c=new Client({host:'127.0.0.1',port:55484,user:'postgres',password:'fixture-only',database:'postgres'});await c.connect();return c;};
const db=await connect(), db2=await connect();
try{
 await db.query(`
 create role anon;create role authenticated;create role service_role;
 create table stock_items(id uuid primary key default gen_random_uuid(),business_id uuid,platform text not null default '',account_type text not null default '',stock_kind text not null default 'complete',username text not null default '',password_cipher text not null default '',profile_name text,profile_pin text default '',provider text not null default '',status text not null default 'available' check(status in ('available','assigned','expiring','expired','client_replacement','provider_replacement','review')),parent_stock_id uuid,acquired_on date,provider_expires_on date,expires_on date,renewal_status text default '',duration_months integer default 12,starts_on_sale boolean default true,cost numeric,sale_price numeric,delivered_on date,client_name text default '',client_whatsapp text default '',related_order_id text,protected_delivery_id uuid,support_case_id uuid,updated_at timestamptz not null default now());
 create table ma2_ops_records(id uuid primary key,module text,title text,status text,payload_cipher text,version integer default 1,archived_at timestamptz,finance_sale_kind text,finance_sale_cents bigint,finance_sale_on date,finance_sale_stock uuid);
 create table notification_log(id uuid primary key,channel text,kind text,attempt integer,status text,detail text);
 create table ma2_customer_orders(stock_id uuid);create table cyberdocs_orders(stock_item_id uuid);create table ma2_finance_moves(stock_purchase_for uuid,source_key text);create table stock_history(stock_id uuid,business_id uuid,action text,detail text);
 create schema ma2_pares_261226;
 create table ma2_pares_261226.pares(numero smallint primary key,tanda smallint,disney uuid references stock_items(id),vix uuid references stock_items(id),pedido text);
 do $$ declare d uuid; v uuid; begin for i in 1..8 loop
 insert into stock_items(platform,username,cost,account_type,password_cipher) values ('Disney Anual','old-d-'||i||'@example.test',35,'Completa','fixture-cipher') returning id into d;
 insert into stock_items(platform,username,cost,account_type,password_cipher) values ('ViX Premium Anual','old-v-'||i||'@example.test',25,'Completa','fixture-cipher') returning id into v;
 insert into ma2_pares_261226.pares values(i,case when i<=3 then 1 else 2 end,d,v,null);
 end loop; end $$;
 grant select,insert,update,delete on stock_items,stock_history,ma2_customer_orders,cyberdocs_orders,ma2_finance_moves to service_role;
 `);
 await db.query(await readFile(new URL('../supabase/migrations/20261229080000_ma2_stock_registration_guard.sql',import.meta.url),'utf8'));
 const insert=async(c,platform,username,scope=null,hashes=[],type='Completa')=>c.query('insert into stock_items(platform,username,business_id,account_type,package_access_hashes,password_cipher) values($1,$2,$3,$4,$5,$6) returning id',[platform,username,scope,type,hashes,'fixture-cipher']);
 const hash=async(p,u)=>(await db.query('select ma2_stock_access_hash($1,$2) h',[p,u])).rows[0].h;
 await db.query('begin');await insert(db,'Disney Anual','shared@example.test');
 const competing=insert(db2,' disney  anual ','SHARED@example.test').then(()=>false,e=>e.code==='23505');
 await new Promise(r=>setTimeout(r,100));await db.query('commit');assert.equal(await competing,true);
 console.log('PASS concurrent complete-account duplicate blocked');
 const shared=await hash('ViX Premium Anual','shared-vix@example.test'),other=await hash('Disney Anual','other@example.test');
 await db.query('begin');await insert(db,'Package A','other@example.test',null,[shared,other],'Paquete');
 const competingPackage=insert(db2,'ViX Premium Anual','shared-vix@example.test').then(()=>false,e=>e.code==='23505');
 await new Promise(r=>setTimeout(r,100));await db.query('commit');assert.equal(await competingPackage,true);
 console.log('PASS concurrent package-versus-individual duplicate blocked');
 await insert(db,'ViX Premium Anual','shared-vix@example.test','11111111-1111-4111-8111-111111111111');
 console.log('PASS isolated shop may reuse identity');
 await assert.rejects(db.query(`insert into stock_items(platform,username,account_type) values('ViX Premium Anual','unique-batch@example.test','Completa'),('ViX Premium Anual','shared-vix@example.test','Completa')`),{code:'23505'});
 assert.equal((await db.query("select count(*) n from stock_items where username='unique-batch@example.test'")).rows[0].n,'0');
 console.log('PASS conflicting batch is entirely rolled back');
 await db.query('set role anon');await assert.rejects(db.query('select * from ma2_stock_registration.access_claims'),{code:'42501'});await db.query('reset role');
 console.log('PASS registry denied to anon');
 await db.query("update stock_items set sale_price=170 where account_type='Paquete'");
 await assert.rejects(db.query("update stock_items set password_cipher='flattened' where account_type='Paquete'"));
 assert.equal((await db.query("select password_cipher from stock_items where account_type='Paquete'")).rows[0].password_cipher,'fixture-cipher');
 console.log('PASS old-version credential flattening rejected; sale metadata allowed');
 await db.query("insert into stock_items(platform,username,stock_kind,profile_name) values ('Disney Anual','shared@example.test','profile','One'),('Disney Anual','shared@example.test','profile','Two')");
 await assert.rejects(db.query("insert into stock_items(platform,username,stock_kind,profile_name) values ('Disney Anual','shared@example.test','profile','ONE')"),{code:'23505'});
 console.log('PASS separate legitimate profiles; duplicate profile rejected');
 const paired=(await db.query("select count(*)::int n, sum(s.cost)::int cost from ma2_pares_261226.pares p join stock_items s on s.id in(p.disney,p.vix)")).rows[0];
 assert.deepEqual(paired,{n:16,cost:480});
 assert.equal((await db.query("select count(*)::int n from ma2_pares_261226.pares where pedido is null")).rows[0].n,8);
 console.log('PASS existing 8 pair relations and all 16 original rows preserved');
 await db.query('set role service_role');await insert(db,'Other','service@example.test');await db.query('reset role');
 console.log('PASS service-role stock insert works without direct registry privileges');
 await db.query('set role service_role');
 const refs=(await db.query('select * from ma2_stock_confirmed_pair_refs()')).rows;
 assert.equal(refs.length,8);assert.equal(refs.every(x=>x.pending),true);
 assert.deepEqual(Object.keys(refs[0]).sort(),['disney','numero','pending','tanda','vix']);
 await db.query('reset role');
 for(const role of ['anon','authenticated']) {
  await db.query('set role '+role);
  await assert.rejects(db.query('select * from ma2_stock_confirmed_pair_refs()'),{code:'42501'});
  await db.query('reset role');
 }
 console.log('PASS exact pair projection only service role; no access credentials');
 await db.query("insert into stock_items select (jsonb_populate_record(null::stock_items,jsonb_build_object('id',gen_random_uuid(),'platform','Legacy','username','legacy@example.test','account_type','Completa','stock_kind','complete','password_cipher','fixture','provider','','status','available','updated_at',now()))).*");
 assert.equal((await db.query("select cardinality(package_access_hashes) n from stock_items where username='legacy@example.test'")).rows[0].n,0);
 console.log('PASS legacy undo snapshot restored without a new column');
 // Current exact pair validator and both checked-in sale functions; their bodies
 // were compared against the active definitions. Only fixture IDs are embedded.
 await db.query(await readFile(new URL('./fixtures/stock-confirmed-pair-trigger.sql',import.meta.url),'utf8'));
 const pairIDs=(await db.query('select disney,vix from ma2_pares_261226.pares')).rows.flatMap(x=>[x.disney,x.vix]);
 await db.query("create constraint trigger ma2_fixture_pair_guard after update or delete on stock_items deferrable initially deferred for each row when (old.id in ("+pairIDs.map(id=>"'"+id+"'::uuid").join(",")+")) execute function ma2_pares_261226.validar()");
 await db.query(await readFile(new URL('../supabase/migrations/20261204101500_ma2_mixed_stock_combo.sql',import.meta.url),'utf8'));
 const wallet=await readFile(new URL('../supabase/migrations/20261204112500_ma2_combo_sale_and_stock_expense.sql',import.meta.url),'utf8');
 await db.query(wallet.slice(wallet.indexOf('create or replace function public.ma2_assign_stock_combo_wallet'),wallet.indexOf('create function public.ma2_link_stock_purchase_expense')));
 const client=(await db.query("insert into ma2_ops_records(id,module,title,status,payload_cipher) values(gen_random_uuid(),'clients','Fixture','active','fixture') returning id")).rows[0].id;
 const g=(await db.query("insert into stock_items(platform,username,account_type,password_cipher,duration_months,cost) values('Spotify','gift@example.test','Completa','fixture-cipher',3,0) returning id")).rows[0].id;
 const sellRows=(await db.query("select id,updated_at::text version from stock_items where id in (select disney from ma2_pares_261226.pares where numero=1 union all select vix from ma2_pares_261226.pares where numero=1 union all select $1::uuid)",[g])).rows;
 const vix=refs[0].vix,disney=refs[0].disney;
 const units=sellRows.map(x=>({id:x.id,version:x.version,price:x.id===g?0:x.id===disney?100:70,gift:x.id===g}));
 const invoke=async(id,entries)=>db.query("select ma2_assign_stock_combo_wallet($1,$2,1,'Fixture','','Disney + ViX Premium anual','mixed',$3,'fixture',null)",[id,client,JSON.stringify(entries)]);
 const rejected=(await db.query("select gen_random_uuid() id")).rows[0].id;
 await assert.rejects(invoke(rejected,units.filter(x=>x.id!==vix)),/Usa Entregar combo con ambos accesos/);
 assert.equal((await db.query("select count(*)::int n from ma2_ops_records where id=$1",[rejected])).rows[0].n,0);
 assert.equal((await db.query("select count(*)::int n from stock_items where id=any($1::uuid[]) and status='available'",[[disney,vix,g]])).rows[0].n,3);
 console.log('PASS actual sale RPC + pair and registration guards reject partial delivery atomically');
 const sold=(await db.query("select gen_random_uuid() id")).rows[0].id;
 await invoke(sold,units);await invoke(sold,units);
 assert.equal((await db.query("select count(*)::int n from ma2_ops_records where id=$1 and finance_sale_kind='combo' and finance_sale_cents=17000",[sold])).rows[0].n,1);
 assert.equal((await db.query("select count(*)::int n from stock_items where id=any($1::uuid[]) and status='assigned' and related_order_id=$2",[[disney,vix,g],sold])).rows[0].n,3);
 assert.equal((await db.query('select sum(cost)::int cost,sum(sale_price)::int price from stock_items where id=any($1::uuid[])',[[disney,vix,g]])).rows[0].cost,60);
 assert.equal((await db.query('select sale_price::int price from stock_items where id=$1',[g])).rows[0].price,0);
 assert.equal((await db.query("select count(*)::int n from stock_history where stock_id=any($1::uuid[])",[[disney,vix,g]])).rows[0].n,3);
 assert.equal((await db.query('select count(*)::int n from ma2_stock_confirmed_pair_refs() where pending')).rows[0].n,7);
 console.log('PASS sale, zero-price Spotify, one receipt, costs intact, 7 pairs remaining and retry idempotent');
 // The historical guard also blocks moving a pending pair cross-store.
 await assert.rejects(db.query("update stock_items set business_id='22222222-2222-4222-8222-222222222222' where id=(select disney from ma2_pares_261226.pares where numero=2)"));
 await db.query("alter table stock_items disable trigger ma2_fixture_pair_guard");
 // A moved pair must fail the whole private projection, not reveal a cross-shop identifier.
 await db.query("update stock_items set business_id='22222222-2222-4222-8222-222222222222' where id=(select disney from ma2_pares_261226.pares where numero=2)");
 await assert.rejects(db.query('select * from ma2_stock_confirmed_pair_refs()'));
 console.log('PASS consumed pair excluded from available; scope violation fails closed');

}finally{await db.end();await db2.end();}
