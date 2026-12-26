import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const url = (s) => `data:text/javascript;base64,${Buffer.from(s).toString("base64")}`;
const compile = (s) =>
  ts.transpileModule(s, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
const read = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");
const password = await import(url(compile(await read("src/lib/customer/password.server.ts"))));
test("customer passwords use independent salts and reject wrong passwords", async () => {
  const a = password.customerSalt(),
    b = password.customerSalt();
  assert.notEqual(a, b);
  const h = await password.customerHash("Fixture-password-123", a);
  assert.equal(h.length, 64);
  assert.notEqual(h, await password.customerHash("Fixture-password-123", b));
  assert.equal(await password.customerMatches("Fixture-password-123", a, h), true);
  assert.equal(await password.customerMatches("wrong", a, h), false);
  assert.equal(await password.customerMatches("Fixture-password-123", a, ""), false);
});
const factory = url(
  `export const createServerFn=()=>({handler:h=>h,validator:v=>({handler:h=>async({data})=>h({data:v(data)})})});`,
);
const auth = url(
  `export const requireAdminCode=async code=>{if(code!=='ma2s_valid')throw new Error('Unauthorized')};`,
);
const ctx = url(
  `export const customerContext=async slug=>{if(!globalThis.__customer.allowed)throw new Error('Denied');return globalThis.__customer.context;};export const customerRecords=async()=>globalThis.__customer.records;export const customerShop=async()=>globalThis.__customer.context.shop;export const customerThrottle=async()=>{};export const customerOwner=async token=>{if(token!=='owner_valid')throw new Error('Unauthorized owner');return{business:{id:globalThis.__customer.context.shop.id,features:globalThis.__customer.ownerFeatures}}};export const customerLogoutSession=async()=>{};`,
);
const ops = url(
  `export const opsDB=()=>({from:table=>{const calls=globalThis.__customer.calls;const filters=[];calls.push({table});const q={select:()=>q,eq:(key,value)=>{calls.push({key,value});if(table==='ma2_customer_orders'&&globalThis.__customer.scopeTest)filters.push(row=>row[key]===value);return q;},is:(key,value)=>{calls.push({key,value});if(table==='ma2_customer_orders'&&globalThis.__customer.scopeTest)filters.push(row=>row[key]===value);return q;},not:()=>q,neq:()=>q,gt:()=>q,gte:(key,value)=>{filters.push(row=>row[key]>=value);return q;},order:()=>q,limit:()=>q,update:value=>{calls.push({update:value});return q;},insert:value=>{calls.push({table,insert:value});return q;},delete:()=>{calls.push({table,delete:true});return q;},in:(key,values)=>{filters.push(row=>values.includes(row[key]));return q;},maybeSingle:async()=>{const by=globalThis.__customer.byTable||{};const has=Object.prototype.hasOwnProperty.call(by,table);return{data:has?by[table]:globalThis.__customer.single,error:null};},single:async()=>({data:globalThis.__customer.single,error:null}),then:(resolve,reject)=>Promise.resolve({data:(globalThis.__customer.rowsByTable[table]??(table==='stock_items'?globalThis.__customer.stock:[])).filter(row=>filters.every(filter=>filter(row))),error:null}).then(resolve,reject)};return q;},rpc:async(name,data)=>{globalThis.__customer.calls.push({name,data});if(name==='ma2_customer_prices')return{data:globalThis.__customer.stock.map(v=>({stock_id:v.id,price_cents:globalThis.__customer.context.account.price_tier==='reseller'?v.reseller_cents:Math.round(v.sale_price*100)})),error:null};return{data:'request-id',error:null}}});export const walletEntries=async()=>globalThis.__customer.wallet||[];export const readRecords=async()=>globalThis.__customer.records;export const readRecord=async id=>globalThis.__customer.recordsById?.[id]??globalThis.__customer.record;export const changeRecord=async(record,patch)=>{globalThis.__customer.calls.push({changeRecord:patch});Object.assign(record,patch);record.version=(record.version||0)+1;return record};export const totals=()=>({balance:0,debt:0});export const createRecord=async(module,title,status,data)=>{globalThis.__customer.calls.push({module,title,status,data})};`,
);
const decrypt = url(`export const encryptPayload=async v=>'encrypted:'+JSON.stringify(v);export const decryptPayload=async v=>String(v).startsWith('encrypted:')?JSON.parse(String(v).slice(10)):{password:'fixture-password'};export const randomToken=()=> 'fixture-token-123456';`);
const date = url(`export const businessToday=()=>globalThis.__customer.today||new Date().toISOString().slice(0,10);`);
const purchaseNotice = url(`export const notifyPaidPurchase=async (id,businessId)=>{globalThis.__customer.purchaseNotices.push({id,businessId})}`);
const purchaseIdentity = url(`export const purchaseRecordId=()=> "00000000-0000-4000-8000-000000000001";`);
const reportSettings = url(compile(await read("src/lib/reports/settings.ts")));
const mockReportSettings = url(`import { DEFAULT_REPORT_SETTINGS } from "${reportSettings}";
export const loadReportSettings=async()=>globalThis.__customer.reportSettings ?? DEFAULT_REPORT_SETTINGS;`);
const visualHelp = url(compile(await read("src/lib/reports/visual-help.ts")));
const customerIntake = url(compile(await read("src/lib/reports/customer-intake.ts")).replaceAll('"./visual-help"', JSON.stringify(visualHelp)));
const dateKey = url(`export const deliveryDateKey = value => value?.slice(0,10) ?? "";`);
const assignedServices = url(compile(await read("src/lib/reports/assigned-services.server.ts"))
  .replaceAll('"@/lib/stock/duration"', JSON.stringify(date))
  .replaceAll('"@/lib/workspace/operations.server"', JSON.stringify(ops)));
async function moduleAt(path) {
  let s = compile(await read(path));
  for (const [name, target] of Object.entries({
    "@tanstack/react-start": factory,
    zod: import.meta.resolve("zod"),
    "./customer.server": ctx,
    "./main-admin.server": url(`export const mainAdminEmail=()=>"owner@example.com";export const mainAdminSignIn=async password=>{if(password!=="fixture-admin-password")throw Error("Denied");return {token:"ma2s_fixture_admin_token",mustChangePassword:false}};`),
    "@/lib/workspace/operations.server": ops,
    "@/lib/notify/notify.server": auth,
    "@/lib/deliveries/deliveries.server": decrypt,
    "./purchase-identity.server": purchaseIdentity,
    "@/lib/stock/duration": date,
    "@/lib/reports/settings": reportSettings,
    "@/lib/reports/customer-intake": customerIntake,
    "@/lib/reports/settings.server": mockReportSettings,
    "@/lib/reports/assigned-services.server": assignedServices,
    "@/lib/stock/delivery-sort": dateKey,
    "./purchase-notify.server": purchaseNotice,
  }))
    s = s
      .replaceAll(`'${name}'`, JSON.stringify(target))
      .replaceAll(`"${name}"`, JSON.stringify(target));
  return import(url(s));
}
const api = await moduleAt("src/lib/customer/customer.functions.ts"),
  manage = await moduleAt("src/lib/customer/manage.functions.ts");
test("only the configured main owner can sign in as administrator, with the existing password", async()=>{
  const s=fixture();
  const data={slug:"ma2",email:"OWNER@example.com",password:"fixture-admin-password"};
  assert.equal((await api.customerSignIn({data})).role,"admin");
  await assert.rejects(api.customerSignIn({data:{...data,password:"wrong"}}),/Correo o contraseña incorrectos/);
  assert.equal(s.calls.length,0);
});
function fixture() {
  const id = crypto.randomUUID();
  return (globalThis.__customer = {
    allowed: true,
    context: {
      account: { id: crypto.randomUUID() },
      client: { id, title: "Fixture", data: {} },
      shop: { id: null, slug: "ma2" },
    },
    records: [],
    recordsById: {},
    byTable: {},
    rowsByTable: {},
    wallet: [],
    today: "",
    calls: [],
    purchaseNotices: [],
    stock: [],
    single: null,
    record: null,
  });
}
test("every customer operation requires server-validated session before database access", async () => {
  const s = fixture();
  s.allowed = false;
  const id = crypto.randomUUID();
  for (const [fn, extra] of [
    [api.customerLoad, {}],
    [api.customerProducts, {}],
    [api.customerBuy, { stockId: id, priceCents: 1500, requestId: id }],
    [api.customerDelivery, { orderId: id }],
    [api.customerDocument, { documentId: id }],
    [api.customerSubmit, { module: "reports", title: "Fixture", message: "Fixture" }],
    [api.customerChangePassword, { currentPassword: "old", password: "Fixture-123456" }],
    [api.customerRechargeLoad, {}],
    [api.customerRechargeCreate, { amount: 15 }],
    [api.customerRechargeCancel, { requestId: id }],
  ])
    await assert.rejects(fn({ data: { slug: "ma2", ...extra } }), /Denied/);
  assert.equal(s.calls.length, 0);
});
test("purchase derives identity from session and passes exact integer cents and retry identifier", async () => {
  const s = fixture(),
    stockId = crypto.randomUUID(),
    requestId = crypto.randomUUID();
  await api.customerBuy({
    data: { slug: "ma2", stockId, requestId, priceCents: 1500, accountId: "forged" },
  });
  assert.deepEqual(s.calls[0], {
    name: "ma2_customer_buy",
    data: {
      p_account: s.context.account.id,
      p_stock: stockId,
      p_price: 1500,
      p_request: requestId,
    },
  });
  assert.equal(s.purchaseNotices.length, 1);
  assert.equal(s.purchaseNotices[0].businessId, null);
  await assert.rejects(
    api.customerBuy({ data: { slug: "ma2", stockId, requestId, priceCents: 15.2 } }),
  );
});
test("only the MA² administrator can assign reseller pricing",async()=>{
 const s=fixture(),accountId=crypto.randomUUID();s.single={id:accountId};
 await assert.rejects(manage.customerManageTier({data:{code:"bad",accountId,tier:"reseller"}}),/Unauthorized/);
 s.context.shop.id=crypto.randomUUID();
 await assert.rejects(manage.customerManageTier({data:{ownerToken:"owner_valid",accountId,tier:"reseller"}}),/Solo MA²/);
 await manage.customerManageTier({data:{code:"ma2s_valid",accountId,tier:"reseller"}});
 assert.ok(s.calls.some(c=>c.update?.price_tier==="reseller"));
 assert.ok(s.calls.some(c=>c.key==="business_id"&&c.value===null));
});
test("store listings scope inventory and never serialize passwords, supplier panels or costs", async () => {
  const s = fixture(),
    id = crypto.randomUUID();
  s.stock = [
    {
      id,
      platform: "Fixture",
      account_type: "Completa",
      stock_kind: "complete",
      sale_price: 15,
      duration_months: 1,
      starts_on_sale: true,
      password_cipher: "SECRET-CIPHER",
      username: "SECRET-USERNAME",
      panel_password_cipher: "SECRET-PANEL",
      provider: "SECRET-PROVIDER",
      cost: 1,
      parent_stock_id: null,
    },
  ];
  const list = await api.customerProducts({ data: { slug: "ma2" } });
  assert.equal(list[0].priceCents, 1500);
  assert.equal(JSON.stringify(list).includes("SECRET"), false);
  assert.ok(s.calls.some((c) => c.key === "business_id" && c.value === null));
  s.context.account.price_tier="reseller";
  s.stock[0].reseller_cents=900;
  const reseller=await api.customerProducts({data:{slug:"ma2"}});
  assert.equal(reseller[0].priceCents,900);
  delete s.stock[0].reseller_cents;
  assert.deepEqual(await api.customerProducts({data:{slug:"ma2"}}),[]);
});
test("delivery requests recheck client ownership and expiry before decrypting snapshot", async () => {
  const s = fixture(),
    orderId = crypto.randomUUID();
  s.single = null;
  await assert.rejects(api.customerDelivery({ data: { slug: "ma2", orderId } }), /no disponible/);
  assert.ok(s.calls.some((c) => c.key === "client_id" && c.value === s.context.client.id));
  s.single = {
    id: orderId,
    title: "Fixture",
    detail: { password_cipher: "secret" },
    expires_on: "2000-01-01",
  };
  await assert.rejects(api.customerDelivery({ data: { slug: "ma2", orderId } }), /venció/);
});
test("portal returns only own records and shared notices without attachments or credentials", async () => {
  const s = fixture();
  s.records = [
    {
      id: "own",
      module: "reports",
      title: "Own",
      status: "pending",
      data: {
        clientId: s.context.client.id,
        message: "Own",
        attachment: "SECRET",
        password: "SECRET",
      },
    },
    {
      id: "other",
      module: "reports",
      title: "Other",
      status: "pending",
      data: { clientId: crypto.randomUUID(), message: "SECRET" },
    },
    {
      id: "public",
      module: "notices",
      title: "Notice",
      status: "active",
      data: { message: "Shared" },
    },
  ];
  const v = await api.customerLoad({ data: { slug: "ma2" } });
  assert.deepEqual(
    v.records.map((r) => r.id),
    ["own", "public"],
  );
  assert.equal(JSON.stringify(v).includes("SECRET"), false);
});
test("merchant customer recharges never use the main shop mailbox or references", async () => {
  const s = fixture();
  s.context.shop.id = crypto.randomUUID();
  const v = await api.customerRechargeLoad({ data: { slug: "merchant" } });
  assert.equal(v.settings, null);
  await assert.rejects(
    api.customerRechargeCreate({ data: { slug: "merchant", amount: 15 } }),
    /esta tienda/,
  );
  assert.equal(s.calls.length, 0);
});
test("customer reports cannot forge another client or privileged reply", async () => {
  const s = fixture();
  s.today = "2026-12-03";
  s.context.client.data.replacementPolicy = "Manual";
  const orderId = crypto.randomUUID(), stockId = crypto.randomUUID();
  s.rowsByTable.ma2_customer_orders = [{ id: orderId, title: "Fixture", stock_id: stockId, expires_on: "2026-12-05" }];
  s.stock = [{ id: stockId, status: "assigned", related_order_id: orderId, expires_on: "2026-12-05", delivered_on: "2026-12-01" }];
  await api.customerSubmit({
    data: {
      slug: "ma2",
      module: "reports",
      title: "Fixture",
      message: "Fixture",
      orderId,
      evidence: "data:image/jpeg;base64,/9j/2Q==",
      failure: { date: "2026-12-03", incident: "other", version: "customer-report-v1",
        confirmations: { readGuide: true, checkedService: true, understandsWarranty: true } },
      clientId: "forged",
      reply: "forged",
    },
  });
  const saved = s.calls.find(call => call.module === "reports");
  assert.equal(saved.data.clientId, s.context.client.id);
  assert.equal(saved.data.reply, undefined);
});
test("business management endpoints authorize before reading accounts or posting funds", async () => {
  const s = fixture(),
    id = crypto.randomUUID();
  for (const [fn, extra] of [
    [manage.customerManageLoad, {}],
    [manage.customerManageCredit, { accountId: id, amount: 15, note: "Fixture", requestId: id }],
    [manage.customerManageReset, { accountId: id }],
    [manage.customerManageInvite, { clientId: id, email: "fixture@example.invalid" }],
    [manage.customerManageReply, { id, version: 1, reply: "Fixture", status: "resolved" }],
    [manage.customerManageActive, { accountId: id, active: false }],
  ])
    await assert.rejects(fn({ data: { code: "wrong", ...extra } }), /Unauthorized/);
  assert.equal(s.calls.length, 0);
});
test("temporary replacement is encrypted, expires after 72 hours and never changes stock or wallet", async () => {
  const s = fixture(), reportId = crypto.randomUUID(), clientId = crypto.randomUUID(), orderId = crypto.randomUUID();
  const report = { id: reportId, module: "reports", status: "pending", version: 1, data: { clientId, orderId, shopId: "main", message: "Falla" } };
  s.record = report;
  s.recordsById = {
    [reportId]: report,
    [clientId]: { id: clientId, module: "clients", status: "active", title: "Fixture", data: { shopId: "main", whatsapp: "528440000000" } },
  };
  s.single = { id: crypto.randomUUID() };
  s.byTable = {
    ma2_customer_orders: { id: orderId, client_id: clientId, created_at: "2026-11-25T12:00:00.000Z", expires_on: "2026-12-25" },
    notification_log: null,
  };
  s.today = "2026-11-30";
  const started = Date.now();
  const result = await manage.customerManageReply({ data: {
    code: "ma2s_valid", id: reportId, version: 1, reply: "Estamos revisando", status: "in_progress",
    temporaryReplacement: { platform: "Netflix", username: "fixture-user", password: "fixture-password", pin: "1234" },
  } });
  assert.equal(result.ok, true);
  assert.ok(result.temporaryReplacement.link.startsWith("https://martgor.shop/e/"));
  const inserted = s.calls.find(call => call.table === "notification_log" && call.insert);
  assert.ok(inserted);
  const payload = JSON.parse(inserted.insert.detail.slice("encrypted:".length));
  assert.equal(payload.username, "fixture-user");
  assert.equal(payload.password, "fixture-password");
  assert.equal(payload.notes, "Perfil / PIN: 1234");
  assert.equal(payload.status, "active");
  assert.equal(payload.protectedWithPassword, true);
  assert.equal(result.temporaryReplacement.accessPassword, payload.accessPassword);
  const lifetime = Date.parse(payload.expiresAt) - started;
  assert.ok(lifetime >= 72 * 60 * 60 * 1000 - 10000 && lifetime <= 72 * 60 * 60 * 1000 + 10000);
  assert.equal(s.record.data.deliveryUrl, result.temporaryReplacement.link);
  assert.equal(s.record.data.temporaryReplacementExpiresAt, payload.expiresAt);
  assert.match(s.record.data.reply, /Contraseña del documento/);
  assert.equal(s.calls.some(call => call.table === "stock_items" || call.name === "ma2_wallet_post"), false);
  s.byTable.notification_log = { detail: inserted.insert.detail, status: "active" };
  const retry = await manage.customerManageReply({ data: {
    code: "ma2s_valid", id: reportId, version: 2, reply: s.record.data.reply, status: "in_progress",
    temporaryReplacement: { platform: "Netflix", username: "fixture-user", password: "fixture-password", pin: "1234" },
  } });
  assert.equal(retry.temporaryReplacement.link, result.temporaryReplacement.link);
  assert.equal(s.calls.filter(call => call.table === "notification_log" && call.insert).length, 1);
});
test("temporary replacement is blocked on warranty days 19–25 for manual balance review", async () => {
  const s = fixture(), reportId = crypto.randomUUID(), clientId = crypto.randomUUID(), orderId = crypto.randomUUID();
  const report = { id: reportId, module: "reports", status: "pending", version: 1, data: { clientId, orderId, shopId: "main" } };
  s.record = report;
  s.recordsById = {
    [reportId]: report,
    [clientId]: { id: clientId, module: "clients", status: "active", title: "Fixture", data: { shopId: "main" } },
  };
  s.single = { id: crypto.randomUUID() };
  s.byTable = { ma2_customer_orders: { id: orderId, client_id: clientId, created_at: "2026-11-10T12:00:00.000Z", expires_on: "2026-12-25" }, notification_log: null };
  s.today = "2026-11-30";
  await assert.rejects(manage.customerManageReply({ data: {
    code: "ma2s_valid", id: reportId, version: 1, reply: "", status: "in_progress",
    temporaryReplacement: { platform: "Netflix", username: "fixture-user", password: "fixture-password" },
  } }), /días 19–25 requieren revisión/);
  assert.equal(s.calls.some(call => call.table === "notification_log" && call.insert), false);
  assert.equal(s.calls.some(call => call.table === "stock_items" || call.name === "ma2_wallet_post"), false);
});
test("merchant credit cannot target an account outside the authorized business", async () => {
  const s = fixture();
  s.context.shop.id = crypto.randomUUID();
  s.single = null;
  await assert.rejects(
    manage.customerManageCredit({
      data: {
        ownerToken: "owner_valid",
        accountId: crypto.randomUUID(),
        amount: 15,
        note: "Fixture",
        requestId: crypto.randomUUID(),
      },
    }),
    /esta tienda/,
  );
  assert.ok(s.calls.some((c) => c.key === "business_id" && c.value === s.context.shop.id));
  assert.equal(
    s.calls.some((c) => c.name === "ma2_wallet_post"),
    false,
  );
});
const sales = await moduleAt("src/lib/sales/sales.functions.ts");
test("public shop signup receipts reject executable URLs and SVG before database access", async () => {
  const s = fixture();
  for (const receiptDataUrl of [
    "javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "data:image/svg+xml;base64,PHN2Zz4=",
  ])
    await assert.rejects(
      sales.salesCreateRequest({
        data: {
          customerName: "Fixture",
          whatsapp: "0000000000",
          businessName: "Fixture",
          planId: "fixture",
          receiptDataUrl,
        },
      }),
    );
  assert.equal(s.calls.length, 0);
});
const menuTypes = await import(url(compile(await read("src/lib/menus/types.ts"))));
test("monthly expiry uses Monterrey date during the UTC date boundary", () => {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-11-18T03:00:00Z"]));
    }
    static now() {
      return new RealDate("2026-11-18T03:00:00Z").getTime();
    }
  };
  try {
    assert.equal(
      menuTypes.businessStatus({ active: true, expiresOn: "2026-11-17", graceDays: 0 }),
      "activo",
    );
    assert.equal(
      menuTypes.businessStatus({ active: true, expiresOn: "2026-11-16", graceDays: 0 }),
      "vencido",
    );
  } finally {
    globalThis.Date = RealDate;
  }
});
const cookieAPI=url(`export const getCookie=name=>globalThis.__session.cookies?.[name]??(name==="ma2_customer_session"?globalThis.__session.cookie:undefined);export const getRequestHeader=()=>"fixture-ip";export const setCookie=(name,value,options)=>{globalThis.__session.set={name,value,options}};export const deleteCookie=name=>{globalThis.__session.deletedCookie=name;if(globalThis.__session.cookies)delete globalThis.__session.cookies[name];};`);
const sessionOps=url(`import{createHash}from'node:crypto';export const hashToken=async v=>createHash('sha256').update(v).digest('hex');export const readRecords=async()=>globalThis.__session.config||[];export const readRecord=async()=>globalThis.__session.client;export const opsDB=()=>({from:table=>{let active, deleting;const q={select:()=>q,delete:()=>{deleting=true;return q;},eq:(k,v)=>{if(k==='active')active=v;if(deleting){globalThis.__session.deletedHash=v;return Promise.resolve({error:null});}return q;},maybeSingle:async()=>({data:table==='catalog_app_state'?null:table==='ma2_customer_sessions'?globalThis.__session.session:table==='ma2_customer_accounts'?(active===true&&!globalThis.__session.account.active?null:globalThis.__session.account):null,error:null}),insert:async value=>{globalThis.__session.insert={table,value};return{error:null}}};return q;}});`);
let sessionSource=compile(await read('src/lib/customer/customer.server.ts'));
for(const [name,target]of Object.entries({'./identity-policy':url(compile(await read('src/lib/customer/identity-policy.ts'))),'@tanstack/react-start/server':cookieAPI,'@/lib/workspace/operations.server':sessionOps,'@/lib/workspace/model':url(compile(await read('src/lib/workspace/model.ts'))),'@/lib/menus/pilot':url(compile(await read('src/lib/menus/pilot.ts'))),'@/lib/appearance/theme':url(compile(await read('src/lib/appearance/theme.ts')))}))sessionSource=sessionSource.replaceAll(`'${name}'`,JSON.stringify(target)).replaceAll(`"${name}"`,JSON.stringify(target));
const sessionAPI=await import(url(sessionSource));
function sessionFixture(){return globalThis.__session={cookie:crypto.randomUUID()+crypto.randomUUID(),client:{id:crypto.randomUUID(),module:'clients',status:'active',title:'Fixture',data:{}},session:{account_id:crypto.randomUUID(),expires_at:new Date(Date.now()+60000).toISOString()},account:{id:crypto.randomUUID(),business_id:null,client_id:crypto.randomUUID(),active:true,email:'fixture@example.test',email_verified_at:'2026-12-23T00:00:00Z'},set:null,insert:null};}
test('customer cookies are HttpOnly and persist only a SHA-256 token hash on the server',async()=>{const s=sessionFixture();await sessionAPI.customerSession(s.account.id);assert.equal(s.set.options.httpOnly,true);assert.equal(s.set.options.sameSite,'lax');assert.equal(s.set.options.path,'/');assert.equal(s.set.value.length,72);assert.equal(s.insert.value.token_hash.length,64);assert.equal(JSON.stringify(s.insert).includes(s.set.value),false);});
test('customer session validation rejects missing, expired, suspended and other-shop sessions',async()=>{let s=sessionFixture();s.cookie='';await assert.rejects(sessionAPI.customerContext('ma2'),/Inicia sesión/);s=sessionFixture();s.session.expires_at='2000-01-01';await assert.rejects(sessionAPI.customerContext('ma2'),/sesión terminó/);s=sessionFixture();s.account.business_id=crypto.randomUUID();await assert.rejects(sessionAPI.customerContext('ma2'),/esta tienda/);s=sessionFixture();s.account.active=false;await assert.rejects(sessionAPI.customerContext('ma2'),/esta tienda/);s=sessionFixture();s.client.status='inactive';await assert.rejects(sessionAPI.customerContext('ma2'),/suspendido/);});
test('an active customer session resolves the server-side account and client',async()=>{const s=sessionFixture();const ctx=await sessionAPI.customerContext('ma2');assert.equal(ctx.client.id,s.client.id);assert.equal(ctx.account.id,s.account.id);assert.equal(ctx.shop.id,null);});

test("a customer session also requires the contact record to belong to its shop", async () => {
  const fixture = sessionFixture();
  const shop = { id: crypto.randomUUID(), slug: "fixture-shop" };
  fixture.account.business_id = shop.id;
  fixture.client.data.shopId = shop.id;
  assert.equal((await sessionAPI.customerContextForShop(shop)).client.id, fixture.client.id);
  fixture.client.data.shopId = crypto.randomUUID();
  await assert.rejects(sessionAPI.customerContextForShop(shop), /acceso está suspendido/);
});

test("main shop recovery ignores the original template phone number",async()=>{const s=sessionFixture();s.config=[{status:"active",data:{whatsapp:"5215500000000"}}];assert.equal((await sessionAPI.customerShop("ma2")).whatsapp,"528443852364");s.config=[{status:"active",data:{whatsapp:"844 385 2364"}}];assert.equal((await sessionAPI.customerShop("ma2")).whatsapp,"844 385 2364");});
test("main store uses independent validated appearance",async()=>{const s=sessionFixture();s.config=[{status:"active",data:{storeAppearance:JSON.stringify({logoImage:"https://example.invalid/logo.png",pageImage:"javascript:bad",cardOpacity:60})}}];const shop=await sessionAPI.customerShop("ma2");assert.equal(shop.logoUrl,"https://example.invalid/logo.png");assert.equal(shop.appearance.pageImage,"");assert.equal(shop.appearance.cardOpacity,60);});

test("main storefront blocks reports that fail the configured intake rules before creating a record", async () => {
  const state = fixture();
  const data = { slug: "ma2", module: "reports", title: "No abre", message: "Necesito ayuda" };
  state.reportSettings = { days: [], from: "00:00", until: "23:59", requireEvidence: false, allowManual: true };
  await assert.rejects(api.customerSubmit({ data }), /recepción de reportes está pausada/);
  state.reportSettings.days = [0, 1, 2, 3, 4, 5, 6];
  state.reportSettings.requireEvidence = true;
  await assert.rejects(api.customerSubmit({ data }), /Adjunta una captura/);
  state.reportSettings.requireEvidence = false;
  await assert.rejects(api.customerSubmit({ data }), /servicio asignado y vigente/);
  assert.equal(state.calls.length, 0);
  await api.customerSubmit({ data: { ...data, module: "questions" } });
  assert.ok(state.calls.some((call) => call.module === "questions"));
});

test("reports link paid web purchases to the verified customer and reject missing payment", async () => {
  const state = fixture(), orderId = crypto.randomUUID();
  const data = { slug: "ma2", module: "reports", title: "No abre", message: "Necesito ayuda", orderId };
  state.today = "2026-12-03";
  await assert.rejects(api.customerSubmit({data}), /ya no está asignado o vigente/);
  state.wallet = [{ request_id: orderId, client_id: state.context.client.id, kind: "purchase", note: "Pedido web por encargo · Canva" }];
  await assert.rejects(api.customerSubmit({data}), /ya no está asignado o vigente/);
  const delivery = { notification_order_id: orderId, service_name: "Canva por invitación · 1 mes",
    created_at: "2026-12-01", expires_on: "2026-12-02" };
  state.rowsByTable.cyberdocs_orders = [delivery];
  await assert.rejects(api.customerSubmit({data}), /ya no está asignado o vigente/);
  delivery.expires_on = "2026-12-04";
  state.calls.length = 0;
  const report = { ...data, evidence: "data:image/jpeg;base64,/9j/2Q==", failure: {
    date: "2026-12-03", incident: "inviteMissing", version: "customer-report-v1",
    confirmations: { readGuide: true, checkedService: true, understandsWarranty: true },
  } };
  await assert.rejects(api.customerSubmit({ data: { ...report, failure: { ...report.failure, date: "2026-12-04" } } }), /fecha de falla/);
  await assert.rejects(api.customerSubmit({ data: { ...report, failure: { ...report.failure, incident: "panel" } } }), /incidencia correspondiente/);
  await assert.rejects(api.customerSubmit({ data: { ...report, failure: { ...report.failure, version: "anterior" } } }), /tres confirmaciones/);
  await assert.rejects(api.customerSubmit({ data: { ...report, evidence: undefined } }), /Adjunta una captura/);
  assert.equal(state.calls.some(call => call.module === "reports"), false);
  await api.customerSubmit({data: report});
  assert.ok(state.calls.some(call=>call.key==="client_id" && call.value===state.context.client.id));
  const saved = state.calls.find(call=>call.module==="reports");
  assert.equal(saved.data.orderId, orderId);
  assert.equal(saved.data.purchaseTitle, "Canva por invitación · 1 mes");
  assert.equal(saved.data.platform, saved.data.purchaseTitle);
  assert.equal(saved.data.failureDate, "2026-12-03");
  assert.equal(saved.data.incident, "inviteMissing");
  assert.equal(saved.data.reportConfirmationVersion, "customer-report-v1");
});

test("customer sessions keep independent cookies for MA² and two commercial shops", async () => {
  const fixture = sessionFixture();
  fixture.cookies = { ma2_customer_session: fixture.cookie };
  await sessionAPI.customerSession(fixture.account.id, "fixture-a");
  const first = fixture.set;
  fixture.cookies[first.name] = first.value;
  await sessionAPI.customerSession(fixture.account.id, "fixture-b");
  const second = fixture.set;
  fixture.cookies[second.name] = second.value;
  assert.notEqual(first.name, second.name);
  assert.notEqual(first.name, "ma2_customer_session");
  await sessionAPI.customerLogoutSession("fixture-a");
  assert.equal(fixture.deletedCookie, first.name);
  assert.equal(fixture.cookies[second.name], second.value);
  assert.equal(fixture.cookies.ma2_customer_session, fixture.cookie);
});

test("a valid legacy commercial session is scoped without replacing the MA² cookie", async () => {
  const fixture = sessionFixture();
  const shop = { id: crypto.randomUUID(), slug: "fixture-legacy" };
  fixture.account.business_id = shop.id;
  fixture.client.data.shopId = shop.id;
  await sessionAPI.customerContextForShop(shop);
  assert.equal(fixture.set.name, "ma2_customer_session_fixture-legacy");
  assert.equal(fixture.set.value, fixture.cookie);
  assert.ok(fixture.set.options.maxAge <= 60);
  assert.equal(fixture.deletedCookie, undefined);
});

test("report evidence is returned only to the authorized store", async () => {
  const state = fixture(), a = crypto.randomUUID(), b = crypto.randomUUID(), report = crypto.randomUUID();
  state.context.shop.id = a;
  state.ownerFeatures = { customer_support: true };
  const attachment = "data:image/jpeg;base64,/9j/2Q==";
  state.recordsById[report] = { module: "reports", data: { shopId: a, attachment } };
  const load = () => manage.customerManageReportEvidence({ data: { ownerToken: "owner_valid", id: report } });
  assert.equal((await load()).image, attachment);
  state.context.shop.id = b;
  await assert.rejects(load(), /no disponible en esta tienda/);
  await assert.rejects(manage.customerManageReportEvidence({ data: { code: "ma2s_valid", id: report } }), /no disponible en esta tienda/);
  state.context.shop.id = a;
  state.ownerFeatures.customer_support = false;
  await assert.rejects(load(), /no está autorizado/);
});

test("launch: dashboard scopes order history to the session and business even with extra request fields",async()=>{
  const s=fixture(), alice=s.context.client.id,bob=crypto.randomUUID(),store=crypto.randomUUID();
  s.scopeTest=true;
  s.rowsByTable.ma2_customer_orders=[
    {id:"A",client_id:alice,business_id:null},
    {id:"B",client_id:bob,business_id:null},
    {id:"C",client_id:alice,business_id:store},
  ];
  for(const [client,other,shop,expected] of [[alice,bob,null,"A"],[bob,alice,null,"B"],[alice,bob,store,"C"]]){
    s.context.client.id=client;
    s.context.shop.id=shop;
    const result=await api.customerLoad({data:{slug:"ma2",clientId:other}});
    assert.deepEqual(result.orders.map(o=>o.id),[expected]);
  }
});

test('a personal email cannot read main-store purchases before verification',async()=>{
  const fixture=sessionFixture();
  fixture.account.email_verified_at=null;
  await assert.rejects(sessionAPI.customerContext('ma2'),/Verifica tu correo/);
});
