import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const modelURL=url(compile(await readFile(new URL('../src/lib/workspace/model.ts',import.meta.url),'utf8')));const model=await import(modelURL);
const factory=url(`export const createServerFn=()=>({handler:h=>h,validator:v=>({handler:h=>async({data})=>h({data:v(data)})})});`);
const auth=url(`export const requireAdminCode=async code=>{if(code!=='ma2s_valid')throw new Error('Unauthorized')};`);
const server=url(`export const readRecords=async(module,{status}={})=>{globalThis.__ops.reads.push([module,status]);return globalThis.__ops.rows.filter(r=>(!module||(Array.isArray(module)?module.includes(r.module):r.module===module))&&(!status||r.status===status));};export const walletEntries=async id=>{globalThis.__ops.reads.push("wallet");return globalThis.__ops.entries.filter(e=>!id||e.client_id===id);};export const totals=entries=>({balance:entries.reduce((s,e)=>s+e.amount_cents/100,0),debt:0});export const portalClient=async(id,token)=>{if(token!=='t'.repeat(72)||id!==globalThis.__ops.client.id)throw new Error('Denied');return globalThis.__ops.client;};export const readRecord=async id=>{const r=globalThis.__ops.rows.find(r=>r.id===id);if(!r)throw new Error('Missing');return r;};export const changeRecord=async(r,p)=>{globalThis.__ops.writes.push(p);return {...r,...p}};export const createRecord=async(module,title,status,data)=>{const r={id:crypto.randomUUID(),module,title,status,data};globalThis.__ops.writes.push(r);return r};export const opsDB=()=>({rpc:async(name,data)=>{globalThis.__ops.writes.push({name,data});return {data:crypto.randomUUID(),error:null}}});`);
const source=compile(await readFile(new URL('../src/lib/workspace/operations.functions.ts',import.meta.url),'utf8')).replaceAll("'@tanstack/react-start'",JSON.stringify(factory)).replaceAll("'zod'",JSON.stringify(import.meta.resolve('zod'))).replaceAll("'./model'",JSON.stringify(modelURL)).replaceAll("'./operations.server'",JSON.stringify(server)).replaceAll("'@/lib/notify/notify.server'",JSON.stringify(auth));const api=await import(url(source.replaceAll('"@tanstack/react-start"',JSON.stringify(factory)).replaceAll('"zod"',JSON.stringify(import.meta.resolve('zod'))).replaceAll('"./model"',JSON.stringify(modelURL)).replaceAll('"./operations.server"',JSON.stringify(server)).replaceAll('"@/lib/notify/notify.server"',JSON.stringify(auth))));
function fixture(){const client={id:crypto.randomUUID(),module:'clients',title:'Fixture',status:'active',data:{},version:1};globalThis.__ops={client,rows:[client],entries:[],writes:[],reads:[]};return globalThis.__ops;}
const portalData=s=>({id:s.client.id,token:'t'.repeat(72)});
test('every private workspace mutation rejects missing or invalid admin credentials',async()=>{const s=fixture();const id=crypto.randomUUID();for(const [fn,params] of [[api.opsLoad,{}],[api.opsImportClients,{}],[api.opsGet,{id}],[api.opsSave,{module:'clients',title:'X',status:'active',payload:{whatsapp:'528440000000'}}],[api.opsArchive,{id,version:1}],[api.walletPost,{clientId:id,amount:1,kind:'recharge',note:'Fixture',requestId:id}],[api.opsPortalLink,{id}]])await assert.rejects(fn({data:{code:'wrong',...params}}),/Unauthorized/);assert.equal(s.writes.length,0);});
test('a client portal never returns another client data or expired document contents',async()=>{const s=fixture();s.rows.push({id:'own',module:'questions',title:'Own',status:'pending',data:{clientId:s.client.id,message:'Own'}},{id:'other',module:'codes',title:'Other',status:'active',data:{clientId:crypto.randomUUID(),value:'secret'}},{id:'private',module:'providers',title:'Private',status:'active',data:{notes:'secret'}},{id:'expired',module:'documents',status:'active',title:'Old',data:{clientId:s.client.id,expiresAt:'2000-01-01T00:00:00Z',attachment:'private'}},{id:'code',module:'codes',status:'active',title:'Old code',data:{clientId:s.client.id,value:'12345',expiresAt:'2000-01-01T00:00:00Z'}});const result=await api.portalLoad({data:portalData(s)});assert.deepEqual(result.records.map(r=>r.id),['own','code']);assert.equal(result.records.find(r=>r.id==='code').data.value,'');await assert.rejects(api.portalLoad({data:{...portalData(s),id:crypto.randomUUID()}}),/Denied/);});
test('client submissions cannot select another recipient or forge replies',async()=>{const s=fixture();await api.portalSubmit({data:{...portalData(s),module:'questions',title:'Question',message:'Test',clientId:'other',reply:'Fake'}});assert.equal(s.writes[0].data.clientId,s.client.id);assert.equal(s.writes[0].data.reply,undefined);await assert.rejects(api.portalSubmit({data:{...portalData(s),module:'codes',title:'Not allowed',message:'Test'}}));});
test('portal submissions are capped while pending requests await attention',async()=>{const s=fixture();for(let i=0;i<20;i++)s.rows.push({module:'questions',status:'pending',data:{clientId:s.client.id}});await assert.rejects(api.portalSubmit({data:{...portalData(s),module:'questions',title:'Question',message:'Test'}}),/20 solicitudes/);assert.equal(s.writes.length,0);});
test('record updates preserve system token hashes and reject stale versions',async()=>{const s=fixture();s.client.data={portalHash:'protected'};await assert.rejects(api.opsSave({data:{code:'ma2s_valid',id:s.client.id,version:2,module:'clients',title:'Nombre Completo',status:'active',payload:{whatsapp:'528440000000',email:'test@example.com'}}}),/cambió/);await api.opsSave({data:{code:'ma2s_valid',id:s.client.id,version:1,module:'clients',title:'Nombre Completo',status:'active',payload:{whatsapp:'528440000000',email:'test@example.com',portalHash:'forged'}}});assert.equal(s.writes[0].data.portalHash,'protected');});
test('client contact accepts no email, validates provided email, and uses a stable reference',()=>{assert.doesNotThrow(()=>model.validatePayload('clients',{whatsapp:'528440000000'}));assert.throws(()=>model.validatePayload('clients',{whatsapp:'528440000000',email:'incorrecto'}),/correo/);assert.doesNotThrow(()=>model.validatePayload('clients',{whatsapp:'528440000000',email:'test@example.com'}));assert.equal(model.validFullName('Nombre Apellido'),true);assert.equal(model.validFullName('Nombre'),false);assert.match(model.transferReferenceMessage('MA-000001'),/MA-000001/);assert.equal(model.transferReferenceMessage(''),'');});
test('wallet mutations use integer cents and negative amounts only for withdrawals and repayments',async()=>{const s=fixture();for(const [kind,amount]of [['recharge',1234],['withdrawal',-1234],['credit',1234],['repayment',-1234]]){await api.walletPost({data:{code:'ma2s_valid',clientId:s.client.id,amount:12.34,kind,note:'Fixture',requestId:crypto.randomUUID()}});assert.equal(s.writes.at(-1).data.p_amount,amount);}await assert.rejects(api.walletPost({data:{code:'ma2s_valid',clientId:s.client.id,amount:-10,kind:'recharge',note:'Fixture',requestId:crypto.randomUUID()}}));});
test('unsafe URLs and unsupported music sources are rejected',()=>{assert.throws(()=>model.validatePayload('songs',{url:'javascript:alert(1)'}));assert.throws(()=>model.validatePayload('songs',{url:'https://example.com/video'}));assert.equal(model.youtubeId('https://youtu.be/dQw4w9WgXcQ'),'dQw4w9WgXcQ');assert.equal(model.youtubeId('https://evil.test/?v=dQw4w9WgXcQ'),'');});
const duration=await import(url(compile(await readFile(new URL('../src/lib/stock/duration.ts',import.meta.url),'utf8'))));
test('calendar-month expiry clamps month ends and leap years',()=>{assert.equal(duration.expiresAfterMonths('2026-01-31',1),'2026-02-28');assert.equal(duration.expiresAfterMonths('2024-01-31',1),'2024-02-29');assert.equal(duration.expiresAfterMonths('2024-02-29',12),'2025-02-28');assert.equal(duration.expiresAfterMonths('2026-11-01',3),'2027-02-01');assert.throws(()=>duration.expiresAfterMonths('2026-02-31',1));});
test('WhatsApp links normalize local and legacy Mexican phone formats',()=>{assert.equal(model.phoneNumber('844 385 2364'),'528443852364');assert.equal(model.phoneNumber('+52 844 385 2364'),'528443852364');assert.equal(model.phoneNumber('+52 1 844 385 2364'),'528443852364');});
test('document lists omit file bytes and downloads recheck ownership and expiry',async()=>{const s=fixture();const own={id:crypto.randomUUID(),module:'documents',status:'active',title:'Own file',data:{clientId:s.client.id,attachment:'data:application/pdf;base64,Zml4dHVyZQ==',filename:'fixture.pdf'}};const other={...own,id:crypto.randomUUID(),data:{...own.data,clientId:crypto.randomUUID()}};s.rows.push(own,other);const list=await api.portalLoad({data:portalData(s)});assert.equal(list.records.find(r=>r.id===own.id).data.attachment,undefined);const file=await api.portalDocument({data:{...portalData(s),documentId:own.id}});assert.equal(file.attachment,own.data.attachment);await assert.rejects(api.portalDocument({data:{...portalData(s),documentId:other.id}}),/no disponible/);own.data.expiresAt='2000-01-01T00:00:00Z';await assert.rejects(api.portalDocument({data:{...portalData(s),documentId:own.id}}),/no disponible/);});
test('clients with outstanding balances cannot be archived and lose access to their funds',async()=>{const s=fixture();s.entries.push({client_id:s.client.id,amount_cents:1000});await assert.rejects(api.opsArchive({data:{code:'ma2s_valid',id:s.client.id,version:1}}),/Primero salda/);assert.equal(s.writes.length,0);});

test('acta requests persist the product, private CURP and attachment without exposing them to the client portal', async () => {
  const s = fixture();
  const product = 'Acta de nacimiento';
  const privateRequestDetails = 'CURP SINTÉTICO DE PRUEBA';
  const attachment = 'data:application/pdf;base64,JVBERi0xLjc=';
  const filename = 'prueba.pdf';
  assert.equal(model.isActaOrder(product), true);
  assert.equal(model.isActaOrder('ACTAS certificadas'), true);
  assert.equal(model.isActaOrder('Netflix'), false);
  const order = await api.opsSave({data: {
    code: 'ma2s_valid', module: 'requests', title: product, status: 'pending',
    payload: {platform: product, clientId: s.client.id, privateRequestDetails, attachment, filename, filetype: 'application/pdf'},
  }});
  s.rows.push(order);
  assert.equal(order.title, order.data.platform);
  const reopen = await api.opsGet({data: {code: 'ma2s_valid', id: order.id}});
  assert.equal(reopen.data.privateRequestDetails, privateRequestDetails);
  assert.equal(reopen.data.attachment, attachment);
  const dashboard = await api.opsLoad({data: {code: 'ma2s_valid'}});
  assert.equal(dashboard.records.find(r => r.id === order.id).data.attachment, undefined);
  const portal = await api.portalLoad({data: portalData(s)});
  const publicOrder = portal.records.find(r => r.id === order.id);
  assert.equal(publicOrder.title, product);
  for (const field of ['privateRequestDetails', 'attachment', 'filename', 'filetype']) {
    assert.equal(publicOrder.data[field], undefined);
  }
  await assert.rejects(api.portalDocument({data: {...portalData(s), documentId: order.id}}), /no disponible/);
  await assert.rejects(api.opsSave({data: {
    code: 'ma2s_valid', module: 'requests', title: product, status: 'pending',
    payload: {platform: product, attachment: 'data:text/html;base64,PGgxPg=='},
  }}), /Adjunta PDF o imagen/);
});

test("stock options skip wallet and unrelated records, and scope delivery contacts", async () => {
  const s = fixture();
  s.client.data = { whatsapp: "528440000000", portalHash: "private", notes: "private" };
  s.client.priceTier = "reseller";
  s.rows.push(
    { id: "provider", module: "providers", title: "Proveedor", status: "active", data: { credit: "50", notes: "private" } },
    { id: "other", module: "clients", status: "active", data: { shopId: "other-shop" } },
    { id: "inactive", module: "clients", status: "inactive", data: {} },
  );
  const form = await api.opsStockOptions({ data: { code: "ma2s_valid", includeClients: false } });
  assert.deepEqual(s.reads, [["providers", undefined]]);
  assert.deepEqual(form, { providers: [{ title: "Proveedor", status: "active", credit: 50 }], clients: [] });
  s.reads.length = 0;
  const delivery = await api.opsStockOptions({ data: { code: "ma2s_valid", includeClients: true } });
  assert.deepEqual(s.reads, [["providers", undefined], ["clients", "active"]]);
  assert.deepEqual(delivery.clients.map(client => client.id), [s.client.id]);
  assert.equal(delivery.clients[0].priceTier, "reseller");
  assert.doesNotMatch(JSON.stringify(delivery), /portalHash|private/);
  await assert.rejects(api.opsStockOptions({ data: { code: "wrong", includeClients: true } }), /Unauthorized/);
});

test("public notices fetch only active notices and keep current pinned promotions", async () => {
  const s = fixture();
  s.rows.push(
    { id: "news", module: "notices", status: "active", data: { public: "Sí" } },
    { id: "sale", module: "notices", status: "active", data: { public: "Sí", pinned: "Sí", kind: "Promoción" } },
    { id: "expired", module: "notices", status: "active", data: { public: "Sí", expiresAt: "2000-01-01T00:00:00Z" } },
    { id: "private", module: "notices", status: "active", data: { public: "No" } },
    { id: "inactive", module: "notices", status: "inactive", data: { public: "Sí" } },
  );
  const notices = await api.storeNotices({});
  assert.deepEqual(s.reads, [["notices", "active"]]);
  assert.deepEqual(notices.map(notice => notice.id), ["sale", "news"]);
  assert.equal(notices[0].kind, "Promoción");
});
