import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const setup=readFileSync('tests/garantia.mjs','utf8').split('await db.exec(`')[1].split('`);')[0];
await db.exec(setup);
await db.exec("alter table public.stock_items add column stock_kind text not null default 'complete';");
await db.exec(readFileSync('supabase/migrations/20261229093000_package_warranty.sql','utf8'));
await db.exec(readFileSync('supabase/migrations/20261229094000_pair_integrity_after_sale.sql','utf8'));
const q=(sql,params=[])=>db.query(sql,params);
const rows=(await q("select disney,vix,pedido from ma2_pares_261226.pares where numero=1")).rows[0];
const {disney:d,vix:v,pedido:o}=rows;
for(const [sql,p] of [
 ["update stock_items set status='available',related_order_id='' where id=$1",[d]],
 ["update stock_items set expires_on=expires_on+10 where id=$1",[d]],
 ["update stock_items set cost=36 where id=$1",[d]],
 ["delete from stock_items where id=$1",[v]]
])await assert.rejects(q(sql,p));
await q("update stock_items set expires_on=expires_on+10 where id in($1,$2)",[d,v]);
const b=(await q("select id,updated_at::text ver,expires_on::text expiry from stock_items where id in($1,$2) order by platform",[d,v])).rows;
const before=(await q("select * from stock_items where id=$1",[v])).rows[0];
await q("select public.ma2_pair_replace(1,$1,$2,$1,$3,$4,'fixture','fixture-cipher',0,'order','','updated')",[d,v,b[0].ver,b[1].ver]);
assert.deepEqual((await q("select * from stock_items where id=$1",[v])).rows[0],before);
assert.equal((await q("select count(*)::int n from stock_items where id in($1,$2) and related_order_id=$3 and status='assigned'",[d,v,o])).rows[0].n,2);
console.log("OK postventa: 4 bloqueos, renovación conjunta y garantía individual con el otro acceso intacto");
await db.close();
