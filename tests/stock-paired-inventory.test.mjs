import test from 'node:test';
import assert from 'node:assert/strict';
import { pairedInventory, pairMatchesSearch, isPairGift } from '../src/lib/stock/paired-inventory.ts';
const make = (id, platform, cost, extra={}) => ({id,businessId:null,platform,cost,stockKind:'complete',durationMonths:12,parentStockId:null,providerExpiresOn:'2027-12-26',username:id+'@example.test',...extra});
const pair = (numero,tanda,extra={}) => ({numero,tanda,disney:'d'+numero,vix:'v'+numero,pending:true,...extra});
const pairs=Array.from({length:8},(_,i)=>pair(i+1,i<3?1:2));
const items=pairs.flatMap(p=>[make(p.disney,'Disney Anual',35),make(p.vix,'ViX Premium Anual',25)]);
const available=new Set(items.map(x=>x.id));
test('one product projects 8 exact pairs, 3/5 and $480 without duplicating records',()=>{
  const snapshot=JSON.stringify(items);
  const out=pairedInventory(items,pairs,available,'2026-12-29');
  assert.equal(out.ready,8);assert.equal(out.reserved.size,16);
  assert.deepEqual(out.pending.map(x=>x.pair.tanda),[1,1,1,2,2,2,2,2]);
  assert.equal(out.pending.reduce((a,r)=>a+r.cost,0),480);
  assert.equal(JSON.stringify(items),snapshot);
  assert.equal(pairMatchesSearch(out.pending[0],'disney + vix'),true);
  assert.equal(pairMatchesSearch(out.pending[0],'v1@example.test'),true);
  assert.equal(pairMatchesSearch(out.pending[0],'v2@example.test'),false);
});
test('missing, cross-store, expired, changed-cost or incomplete component blocks complete pair',()=>{
  for(const changed of [
    items.filter(x=>x.id!=='d1'),
    items.map(x=>x.id==='d1'?{...x,businessId:'other'}:x),
    items.map(x=>x.id==='d1'?{...x,providerExpiresOn:'2026-12-28'}:x),
    items.map(x=>x.id==='d1'?{...x,cost:100}:x),
    items.map(x=>x.id==='d1'?{...x,durationMonths:1}:x),
  ]){
    const out=pairedInventory(changed,pairs,available,'2026-12-29');
    assert.equal(out.ready,7);assert.equal(out.reserved.has('d1'),true);assert.equal(out.reserved.has('v1'),true);
  }
  const out=pairedInventory(items,pairs,new Set([...available].filter(id=>id!=='d1')),'2026-12-29');
  assert.equal(out.ready,7);
});
test('completed pair never returns an independent available component even on a stale listing',()=>{
  const out=pairedInventory(items,pairs.map(p=>p.numero===1?{...p,pending:false}:p),available,'2026-12-29');
  assert.equal(out.ready,7);assert.equal(out.pending.length,7);assert.equal(out.reserved.has('d1'),true);
});
test('the gift is exactly Spotify three months',()=>{
  assert.equal(isPairGift({platform:'Spotify Premium',months:3}),true);
  assert.equal(isPairGift({platform:'Spotify',months:1}),false);
  assert.equal(isPairGift({platform:'Netflix',months:3}),false);
});
