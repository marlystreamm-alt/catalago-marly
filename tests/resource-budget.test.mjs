import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, writeFileSync, readdirSync, mkdirSync, rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import ts from 'typescript';
import sharp from 'sharp';
const read=f=>readFileSync(f,'utf8');
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const moduleFrom=s=>import('data:text/javascript;base64,'+Buffer.from(compile(s)).toString('base64'));
test('Netlify only skips operational markdown, including mixed commits and missing base',()=>{
 const cwd=mkdtempSync(join(tmpdir(),'ma2-budget-'));
 const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
 try{
  git('init','-q');mkdirSync(join(cwd,'docs/operacion'),{recursive:true});
  const commit=(...files)=>{for(const f of files)writeFileSync(join(cwd,f),crypto.randomUUID());
    git('add','.');git('-c','user.email=fixture@example.invalid','-c','user.name=fixture','commit','-qm','fixture');return git('rev-parse','HEAD')};
  const base=commit('app.ts'),docs=commit('docs/operacion/prueba.md','AGENTS.md','README.md'),mixed=commit('docs/operacion/prueba.md','app.ts');
  const status=(from,to)=>spawnSync(process.execPath,[resolve('scripts/skip-docs-build.mjs')],{cwd,env:{...process.env,CACHED_COMMIT:from,COMMIT_REF:to}}).status;
  assert.deepEqual([status(base,docs),status(base,mixed),status('',mixed),status(base,base),status('f'.repeat(40),docs)],[0,1,1,1,1]);
 }finally{rmSync(cwd,{recursive:true,force:true})}
});
test('preview dimensions, decoding, smaller bytes and unchanged originals',async()=>{
 const dir='src/generated-guides';
 if(!readdirSync(dir).some(n=>n.endsWith('.webp')))execFileSync(process.execPath,['scripts/prepare-guides.mjs']);
 const files=readdirSync(dir).filter(n=>n.endsWith('.webp'));
 assert.equal(files.length,13);
 for(const f of files){
  const a=readFileSync('public/guias-ma2/'+f.replace('.webp','.png')),b=readFileSync(join(dir,f));
  const x=await sharp(a).metadata(),y=await sharp(b).metadata();
  assert.deepEqual([x.width,x.height],[y.width,y.height]);assert.ok(b.length<a.length);
  await sharp(b).raw().toBuffer();
 }
});
test('IMAP skips only a stable, fully processed mailbox',async()=>{
 const code=read('src/lib/recharges/mail.server.ts');
 const part=code.slice(code.indexOf('const validity ='),code.indexOf('const batch ='));
 const {scan}=await moduleFrom('export async function scan(row,mailbox,client){'+part+'return ids}');
 const run=(uidValidity,uidNext,last_uid=41)=>scan({uid_validity:'5',last_uid,started_at:0},{uidValidity,uidNext},{search:async()=>[42]});
 assert.deepEqual(await run(5,42),[]);
 for(const args of [[5,43],[6,42],[5,undefined],[5,1,0]])assert.deepEqual(await run(...args),[42]);
});
test('delivery pagination preserves store scope, timestamp ties and history, excluding attachments',async()=>{
 const s=read('src/lib/deliveries/deliveries.server.ts');
 const body=s.slice(s.indexOf('export async function listDeliveryRows'),s.indexOf('export async function getDeliveryRow')).replace(/const \{opsDB\}=await import\(.*?\);/,'const opsDB=()=>globalThis.fixtureDB;');
 const {listDeliveryRows}=await moduleFrom('const CHANNEL="protected_delivery";'+body);
 const calls=[];
 globalThis.fixtureDB=new Proxy({data:[],error:null},{get(obj,k){return k==='then'?undefined:k in obj?obj[k]:(...args)=>{calls.push([k,...args]);return globalThis.fixtureDB}}});
 try{
  await listDeliveryRows(null);
  assert.ok(calls.some(c=>c[0]==='is'&&c[1]==='delivery_business_id'&&c[2]===null));
  calls.length=0;
  const at='2026-12-25T03:00:00.000+00:00';
  await listDeliveryRows('shop',{at,id:'abc'});
  assert.ok(calls.some(c=>c[0]==='eq'&&c[1]==='delivery_business_id'&&c[2]==='shop'));
  assert.ok(calls.some(c=>c[0]==='or'&&c[1]==='created_at.lt.'+at+',and(created_at.eq.'+at+',id.lt.abc)'));
  assert.deepEqual(calls.filter(c=>c[0]==='order').map(c=>c[1]),['created_at','id']);
  assert.deepEqual(calls.at(-1),['limit',25]);
 }finally{delete globalThis.fixtureDB}
 const a=read('src/lib/deliveries/deliveries.functions.ts');
 const logic=a.slice(a.indexOf('const out: ProtectedDelivery[]'),a.indexOf('const createSchema')).split('\n  });')[0];
 const {page}=await moduleFrom(a.slice(a.indexOf('function assertDocumentScope'),a.indexOf('const idSchema'))+a.slice(a.indexOf('function publicOf'),a.indexOf('function expired'))+'export async function page(rows,businessId){const s={decryptPayload:JSON.parse};'+logic+'}');
 const rows=Array.from({length:25},(_,i)=>({id:String(i),created_at:'2026-12-25T00:00:00Z',detail:JSON.stringify({businessId:i?'A':'B',password:'private',images:['demo'],attachment:{dataUrl:'fake'},history:['ok']})}));
 const result=await page(rows,'A');
 assert.equal(result.items.length,24);assert.equal(result.next.id,'24');
 for(const r of result.items){assert.deepEqual(r.history,['ok']);assert.equal(r.password,undefined);assert.equal(r.attachment,null);assert.equal(r.imageCount,1);assert.deepEqual(r.images,[])}
});
test('hidden finance panel pauses requests and resumes once without overlap',async()=>{
 const s=read('src/components/workspace/finance-panel.tsx');
 const logic=s.slice(s.indexOf('let active=true, loading=false'),s.indexOf('},[clock.reconciling,busy,tab]'));
 const {mount}=await moduleFrom('export function mount(document,financeLoad,setInterval,clearInterval){const getSavedCode=()=>"mock",setData=()=>{};'+logic+'}');
 let tick,change,calls=0,removed=false;
 const doc={hidden:true,addEventListener:(_,fn)=>change=fn,removeEventListener:(_,fn)=>removed=change===fn};
 const clear=mount(doc,async()=>{calls++},fn=>tick=fn,()=>{});
 tick();tick();assert.equal(calls,0);
 doc.hidden=false;change();change();tick();assert.equal(calls,1);
 clear();assert.equal(removed,true);
});
test('commercial pilot is gated before mutations and public access',async()=>{
 const pilot=read('src/lib/menus/pilot.ts');
 const {commercialPilotsPaused,isCommercialPilot}=await moduleFrom(pilot);
 assert.equal(commercialPilotsPaused,true);assert.equal(isCommercialPilot('martgor-piloto-comercial'),true);assert.equal(isCommercialPilot('main'),false);
 const s=read('src/lib/catalog/directory-menu.functions.ts');
 for(const name of ['directoryRequestPilot','directoryAdminStartPilot']){
  const handler=s.split('export const '+name)[1].split('.handler(async ({ data }) => {')[1].trim();
  assert.ok(handler.startsWith('if(commercialPilotsPaused) throw'));
 }
 assert.ok(read('src/lib/menus/menus.server.ts').includes('if(demo && commercialPilotsPaused)return null'));
});
