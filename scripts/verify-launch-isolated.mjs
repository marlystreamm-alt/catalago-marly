import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema ma2_private;create schema extensions;create extension pgcrypto with schema extensions;
create schema storage;create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;`);
const files=fs.readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort().map(n=>'supabase/migrations/'+n);
if(!process.argv.includes('--verification-only'))files.push('tests/customer-invitation.integration.sql');
files.push('tests/activation-and-reminders.integration.sql');
for(const path of files){
if(path.includes('20261202110000'))await db.exec(`create table public.protected_deliveries(id uuid primary key,token text,platform text,client_name text,whatsapp text,username text,password_cipher text,notes text,status text,expires_at timestamptz,max_views int4,view_count int4,last_viewed_at timestamptz,created_at timestamptz,updated_at timestamptz);create table public.protected_delivery_events(id uuid primary key,delivery_id uuid,event_type text,detail text,created_at timestamptz);`);
if(path.includes('20261202031000'))await db.exec(`insert into public.ma2_product_prices(product_key,name,kind,months,retail_cents,published)values('demo','Demo','complete',1,100,true);insert into public.catalog_app_state(id,state)values(1,'{}') on conflict do nothing;`);
if(path.includes('20261127103000'))await db.exec(`alter table public.stock_items add column if not exists cost numeric, add column if not exists sale_price numeric,add column if not exists related_order_id text not null default '',add column if not exists protected_delivery_id uuid,add column if not exists renewal_status text not null default '',add column if not exists renewal_notified_at timestamptz;`);
try{await db.exec(fs.readFileSync(path,'utf8'));console.log('OK',path)}
catch(e){console.error('FAIL',path,e.message,e.position,e.where?.slice(0,250));process.exit(1)}
}
// No Supabase URL, production key, dump or network connection is used.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {datesFor} from '../src/lib/planner/period.ts';
import {encryptPayload,decryptPayload} from '../src/lib/deliveries/deliveries.server.ts';
import {sendMultipartBackup,recoverEncryptedBackup} from '../src/lib/backups/backup-multipart.server.mjs';
import {encryptBackup} from '../src/lib/backups/backup-crypto.server.mjs';
process.env.MA2_SESSION_SECRET=randomBytes(32).toString('hex');
process.env.MA2_PLANNER='enabled';
const {BACKUP_TABLES,readSnapshot}=await import('../src/lib/backups/backup-snapshot.server.mjs');
const query=async(sql,args=[])=>(await db.query(sql,args)).rows;
const first=async(sql,args)=>Object.values((await query(sql,args))[0])[0];
assert.equal(await first("select has_table_privilege('anon','ma2_planner','select')"),false);
assert.equal(await first("select has_function_privilege('authenticated','ma2_claim_reminders()','execute')"),false);
await db.exec("set role service_role");
const dates=datesFor('2028-01-31','monthly',3);
assert.deepEqual(dates,['2028-01-31','2028-02-29','2028-03-31']);
assert.deepEqual(datesFor('2026-12-28','weekly',2),['2026-12-28','2027-01-04']);
assert.equal(datesFor('2026-12-31','daily',2)[1],'2027-01-01');
const series=randomUUID();
for(const due of dates){
 const value=await encryptPayload({title:'Actividad de prueba',area:'Familiar'});
 await query("insert into ma2_planner(id,due,payload_cipher,series_id,reminder) values(gen_random_uuid(),$1,$2,$3,'08:17')",[due,value,series]);
}
await query('update ma2_planner set done=true where due=$1',[dates[0]]);
const saved=await query("select *,reminder::text as slot from ma2_planner order by due");
assert.deepEqual(saved.map(s=>s.done),[true,false,false]);
assert.equal(saved[1].slot,'08:17:00');
assert.equal((await decryptPayload(saved[1].payload_cipher)).area,'Familiar');
for(const done of [true,false])await query("insert into ma2_planner(id,due,payload_cipher,reminder,done) values(gen_random_uuid(),(now() at time zone 'America/Monterrey')::date,$1,'00:00',$2)",[await encryptPayload({title:'Aviso',area:'Comercial'}),done]);
const claim=async()=> (await query('select * from ma2_claim_reminders()'))[0];
const finish=async(token,ok)=>first('select ma2_finish_reminders($1,$2)',[token,ok]);
const one=await claim();
assert.equal(one.qty,1);
assert.equal(await claim(),undefined);
assert.equal(await finish(one.claim,false),1);
assert.equal(await first('select count(*)::int from ma2_planner where notified_at is not null'),0);
assert.equal(await claim(),undefined);
await db.exec("update ma2_planner set retry_after=now()-interval '1 minute' where reminder_attempts=1");
const two=await claim();
assert.equal(await finish(one.claim,true),0);
assert.equal(await finish(two.claim,true),1);
assert.equal(await claim(),undefined);
console.log('OK minute 08:17, lease, retry, stale receipt and confirmation');
if(process.argv.includes('--verification-only')){await db.close();process.exit(0);}
const adapter={rpc:async(name,args)=>({data:await first('select ma2_snapshot_planner_v1($1)',[args.use_alternate])})};
const payload=await readSnapshot(adapter);
const alt=await readSnapshot(adapter,true);
assert.deepEqual(Object.keys(payload.tables).sort(),Object.keys(alt.tables).sort());
const envelopes=[],key=randomBytes(32);
await sendMultipartBackup(payload,{key,partSize:1024},async p=>{
 envelopes.push(encryptBackup(p,key));
 return {id:String(envelopes.length),name:'MARTGOR_test.enc.json'};
},true);
const manifest=envelopes.pop();
assert.throws(()=>recoverEncryptedBackup(manifest,envelopes.slice(1),key));
assert.throws(()=>recoverEncryptedBackup(manifest,envelopes,randomBytes(32)));
const restored=recoverEncryptedBackup(manifest,envelopes,key);
assert.deepEqual(restored,payload);
await db.exec("reset role;create schema verification");
let rows=0;
for(const name of BACKUP_TABLES){
 assert.match(name,/^[a-z_0-9]+$/);
 await query('create table verification.'+name+' as select * from public.'+name+' with no data');
 await query('insert into verification.'+name+' select * from json_populate_recordset(null::verification.'+name+',$1::json)',[JSON.stringify(restored.tables[name])]);
 const count=Number(await first('select count(*) from verification.'+name));
 assert.equal(count,restored.tables[name].length);
 rows+=count;
}
const recovered=await first('select payload_cipher from verification.ma2_planner where series_id=$1 limit 1',[series]);
assert.equal((await decryptPayload(recovered)).title,'Actividad de prueba');
console.log('OK isolated recovery',{tables:BACKUP_TABLES.length,rows,parts:envelopes.length});
await db.close();
