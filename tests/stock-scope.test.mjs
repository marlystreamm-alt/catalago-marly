import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const db=url(`export const supabaseAdmin={from:()=>{const s=globalThis.__stockScope;const filters=[];const q={update:payload=>{s.payload=payload;return q},insert:payload=>{s.inserted=true;s.payload=payload;return q},eq:(k,v)=>{filters.push([k,v]);return q},is:(k,v)=>{filters.push([k,v]);return q},select:()=>q,single:async()=>{s.filters=filters;return (s.inserted||filters.some(([k,v])=>k==='business_id'&&v===s.business))?{data:{id:'fixture',business_id:s.business,cost:s.payload.cost,acquired_on:s.payload.acquired_on,provider_expires_on:s.payload.provider_expires_on},error:null}:{data:null,error:{message:'Scope denied'}}}};return q;}};`);
const encryption=url(`export const encryptPayload=async()=>'';`);
const duration=url(compile(await readFile(new URL('../src/lib/stock/duration.ts',import.meta.url),'utf8')));
const source=compile(await readFile(new URL('../src/lib/stock/stock.server.ts',import.meta.url),'utf8')).replaceAll('"@/integrations/supabase/client.server"',JSON.stringify(db)).replaceAll('"@/lib/deliveries/deliveries.server"',JSON.stringify(encryption)).replaceAll("'./duration'",JSON.stringify(duration));
const api=await import(url(source));
test('stock updates enforce the owning business and cannot overwrite another business record',async()=>{globalThis.__stockScope={business:'owner-a',filters:[]};await assert.rejects(api.saveStock({id:'fixture',businessId:'owner-b'}));await api.saveStock({id:'fixture',businessId:'owner-a'});assert.ok(globalThis.__stockScope.filters.some(([k,v])=>k==='business_id'&&v==='owner-a'));});
test('administrator stock updates remain scoped to stock with no customer business',async()=>{globalThis.__stockScope={business:'owner-a',filters:[]};await assert.rejects(api.saveStock({id:'fixture',businessId:null}));globalThis.__stockScope.business=null;await api.saveStock({id:'fixture',businessId:null});assert.ok(globalThis.__stockScope.filters.some(([k,v])=>k==='business_id'&&v===null));});

test('stock preserves missing costs and explicit zero through saving and reading', async () => {
  assert.equal((await api.rowToStock({ cost: null })).cost, null);
  assert.equal((await api.rowToStock({ cost: 0 })).cost, 0);
  for (const business of [null, 'owner-a']) {
    globalThis.__stockScope = { business, filters: [] };
    for (const cost of [null, 0, 25.5]) {
      const saved = await api.saveStock({ id: 'fixture', businessId: business, cost });
      assert.equal(globalThis.__stockScope.payload.cost, cost);
      assert.equal(saved.cost, cost);
    }
  }
});

test('stock calculates a new provider expiry from purchase while preserving manual and historical dates',async()=>{
  for (const businessId of [null, 'owner-a']) {
    globalThis.__stockScope={business:businessId,filters:[]};
    const fields={id:'',businessId,acquiredOn:'2027-01-31',durationMonths:1,startsOnSale:true};
    const automatic=await api.saveStock(fields);
    assert.equal(automatic.providerExpiresOn,'2027-02-28');
    assert.equal(automatic.acquiredOn,'2027-01-31');
    assert.equal(automatic.expiresOn,null);
    const manual=await api.saveStock({...fields,providerExpiresOn:'2027-02-16'});
    assert.equal(manual.providerExpiresOn,'2027-02-16');
    globalThis.__stockScope={business:businessId,filters:[]};
    const historical=await api.saveStock({...fields,id:'fixture',providerExpiresOn:null});
    assert.equal(historical.providerExpiresOn,null);
  }
});
