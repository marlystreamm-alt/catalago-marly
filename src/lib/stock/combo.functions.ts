import { getPublicConnection } from "@/integrations/supabase/environment";
import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {isStockClosure,profileSlot} from "@/lib/stock/profile-occupancy";
import type {ProtectedDeliveryPrivate} from "@/lib/deliveries/types";
import { stockCredentialsText } from "./delivery-panel";
import { comboServices } from "./combo-delivery";
const auth=z.object({code:z.string().min(4).max(1000)});
const kind = z.enum(["profile", "complete", "mixed"]);
const comboUnit = z.object({
  id: z.string().uuid(),
  version: z.string().datetime({ offset: true }),
  price: z.number().finite().min(0).max(1000000)
    .refine(price => Math.abs(price * 100 - Math.round(price * 100)) < 1e-6, "Usa como máximo dos decimales"),
  gift: z.boolean().default(false),
}).refine(unit => !unit.gift || unit.price === 0, "El obsequio debe tener importe de $0");
type ComboInventoryRow = {
  id: string;
  platform: string;
  stock_kind: "profile" | "complete";
  account_type: string;
  parent_stock_id: string | null;
  duration_months: number;
  sale_price: number | null;
  expires_on: string | null;
  provider_expires_on: string | null;
  status: string;
  updated_at: string;
  username: string;
  profile_name: string | null;
  password_cipher: string;
  support_case_id: string | null;
  renewal_status: string | null;
};
async function gate(code:string){await (await import("@/lib/notify/notify.server")).requireAdminCode(code);}
export const comboStockLoad=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({kind,packageNumber:z.number().int().positive().optional()}).parse(v)).handler(async({data})=>{
 await gate(data.code);
 const db=(await import("@/lib/workspace/operations.server")).opsDB();
 const refs=await db.rpc("ma2_stock_confirmed_pair_refs");
 if(refs.error)throw Error("No se pudo comprobar la vinculación de paquetes.");
 const reserved=new Set((refs.data??[]).flatMap((p:{disney:string;vix:string})=>[p.disney,p.vix]));
 const pick=refs.data?.find((p:{numero:number;pending:boolean})=>p.pending&&p.numero===data.packageNumber);
 if(data.packageNumber&&!pick)throw Error("El paquete ya no está disponible.");
 const inventory: ComboInventoryRow[] = [];
 for (let from = 0; ; from += 500) {
   const { data: rows, error } = await db.from("stock_items")
     .select("id,platform,stock_kind,account_type,parent_stock_id,duration_months,sale_price,expires_on,provider_expires_on,status,updated_at,username,profile_name,password_cipher,support_case_id,renewal_status")
     .is("business_id", null).order("id").range(from, from + 499);
   if (error) throw new Error("No se pudo consultar el stock");
   inventory.push(...(rows ?? []));
   if ((rows?.length ?? 0) < 500) break;
 }
 const families = new Map<string, ComboInventoryRow[]>();
 for (const row of inventory) if (row.parent_stock_id) {
   const children = families.get(row.parent_stock_id) || [];
   children.push(row);
   families.set(row.parent_stock_id, children);
 }
 const byId = new Map(inventory.map(row => [row.id, row]));
 const today = (await import("./duration")).businessToday();
 const prices = new Map((await (await import("@/lib/customer/pricing.server")).savedPrices()).map(row => [row.product_key, row]));
 const { pricingKey } = await import("@/lib/customer/pricing");
 const eligible = (row: ComboInventoryRow) => {
   const parent = row.parent_stock_id ? byId.get(row.parent_stock_id) : undefined;
   const providerDate = row.provider_expires_on || parent?.provider_expires_on;
   const closed = (item?: ComboInventoryRow) => Boolean(item && (item.support_case_id ||
     item.renewal_status === "Pendiente de recuperación" || isStockClosure(item.renewal_status)));
   return row.status === "available" && row.username && row.password_cipher && !closed(row) && !closed(parent) &&
     row.account_type !== "split_parent" && !families.has(row.id) &&
     (!row.expires_on || row.expires_on >= today) && (!providerDate || providerDate >= today);
 };
 const occupancy = (row: ComboInventoryRow) => (families.get(row.parent_stock_id || "") || [row]).map(unit =>
   profileSlot({ status: unit.status, renewalStatus: unit.renewal_status, supportCaseId: unit.support_case_id }, Boolean(eligible(unit))));
 return inventory.filter(row => (!reserved.has(row.id)||pick?.disney===row.id||pick?.vix===row.id) && eligible(row) && (data.kind === "mixed" || row.stock_kind === data.kind))
 .sort((a, b) => a.platform.localeCompare(b.platform, "es") || a.id.localeCompare(b.id)).map(row => ({
   id: String(row.id), platform: String(row.platform), type: String(row.account_type),
   stockKind: row.stock_kind === "profile" ? "profile" as const : "complete" as const,
   email: (row.parent_stock_id ? byId.get(row.parent_stock_id)?.username : null) || row.username,
   profileName: row.profile_name || "",
   occupancy: row.stock_kind === "profile" ? occupancy(row) : [],
   providerExpiry: row.provider_expires_on as string|null, months: Number(row.duration_months), expires: row.expires_on as string | null,
   version: String(row.updated_at), price: Number(row.sale_price) > 0 ? Number(row.sale_price)
     : Number(prices.get(pricingKey(row.platform, row.stock_kind, row.duration_months))?.retail_cents || 0) / 100,
 }));
});
export const comboAssign=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({packageNumber:z.number().int().positive().optional(),requestId:z.string().uuid(),pendingOrderId:z.string().uuid().optional(),clientId:z.string().uuid(),title:z.string().trim().min(2).max(140),kind,protected:z.boolean(),items:z.array(comboUnit).min(2).max(20)}).parse(v)).handler(async({data})=>{
 await gate(data.code);
 const ops=await import("@/lib/workspace/operations.server"),ds=await import("@/lib/deliveries/deliveries.server"),db=ops.opsDB();
 const client=await ops.readRecord(data.clientId);
 if(client.module!=="clients"||client.status!=="active"||(client.data.shopId&&client.data.shopId!=="main"))throw new Error("Cliente no disponible");
 if(!(await import("@/lib/workspace/model")).validWhatsApp(client.data.whatsapp||""))throw new Error("Actualiza el WhatsApp del cliente antes de entregar el combo.");
 const {transferReferenceMessage}=await import("@/lib/workspace/model");
 if(!client.title.trim())throw new Error("Completa el nombre del cliente antes de entregar el combo.");
 const items = new Map(data.items.map(unit => [unit.id, unit]));
 const ids = [...items.keys()].sort();
 if (ids.length !== data.items.length) throw new Error("No repitas una cuenta");
 const composition = JSON.stringify(ids.map(id => {
   const unit = items.get(id)!;
   return [id, Math.round(unit.price * 100), unit.gift];
 }));
 const existing=await ops.readRecord(data.requestId).catch(()=>null);
 if(existing){if(existing.data.pendingOrderId!==data.pendingOrderId||existing.module!=="requests"||existing.data.clientId!==client.id||existing.data.comboStockIds!==JSON.stringify(ids)||(existing.data.comboComposition && existing.data.comboComposition!==composition))throw new Error("Solicitud ya utilizada");return {id:existing.id,text:existing.data.reply||"",url:existing.data.deliveryUrl||""};}
 const {data:raw,error}=await db.from("stock_items").select("*").in("id",ids).is("business_id",null);
 if(error||raw?.length!==ids.length)throw new Error("No se encontraron todas las cuentas");
 const stock=await Promise.all(raw.map((r:any)=>(import("./stock.server")).then(s=>s.rowToStock(r))));
 const refs=await db.rpc("ma2_stock_confirmed_pair_refs");
 if(refs.error)throw Error("Actualiza los paquetes antes de entregar.");
 const involved=(refs.data??[]).filter((p:{disney:string;vix:string})=>items.has(p.disney)||items.has(p.vix));
 const pair=involved[0];
 if(pair||data.packageNumber){
  if(involved.length!==1||!pair?.pending||pair.numero!==data.packageNumber||!items.has(pair.disney)||!items.has(pair.vix)||
     items.get(pair.disney)?.gift||items.get(pair.vix)?.gift||stock.length!==3||
     !stock.some(u=>items.get(u.id)?.gift&&/\bspotify\b/i.test(u.platform)&&u.durationMonths===3))throw Error("Elige un paquete completo y su obsequio Spotify de tres meses.");
  const order=[pair.disney,pair.vix];
  stock.sort((a,b)=>(order.indexOf(a.id)+3)%3-(order.indexOf(b.id)+3)%3);
 }
 const { businessToday, customerExpiryAtDelivery } = await import("./duration");
 const { deliveryDateLabel } = await import("./delivery-sort");
 const today = businessToday();
 if (stock.some(unit => unit.status !== "available" || (data.kind !== "mixed" && unit.stockKind !== data.kind) ||
     isStockClosure(unit.renewalStatus) || !unit.username || !unit.password || unit.updatedAt !== items.get(unit.id)?.version ||
     Boolean(unit.expiresOn && unit.expiresOn < today))) {
   throw new Error("Una cuenta ya no está disponible. Actualiza el inventario.");
 }
 const lines = stock.map(unit => {
   const expiry = unit.startsOnSale ? customerExpiryAtDelivery(today, unit.durationMonths) : unit.expiresOn;
   if(unit.packageAccesses?.length) return stockCredentialsText(unit)+(expiry?"\nVencimiento: "+deliveryDateLabel(expiry):"");
   return [
     unit.platform + " · " + unit.accountType + (items.get(unit.id)?.gift ? " · Obsequio" : ""),
     "Usuario: " + unit.username,
     "Contraseña: " + unit.password,
     unit.profileName && "Perfil: " + unit.profileName,
     unit.profilePin && "PIN: " + unit.profilePin,
     unit.panelUrl && "Link del panel: " + unit.panelUrl,
     unit.panelUsername && "Usuario del panel: " + unit.panelUsername,
     unit.panelPassword && "Contraseña del panel: " + unit.panelPassword,
     expiry && "Vencimiento: " + deliveryDateLabel(expiry),
   ].filter(Boolean).join("\n");
 }).join("\n\n");
 const now = new Date().toISOString();
 const phone = client.data.whatsapp || "";
 const total = data.items.reduce((sum, item) => sum + Math.round(item.price * 100), 0) / 100;
 let url="",reply=lines,document:string|null=null;
 if(data.protected){
  const token=ds.randomToken(),accessPassword=ds.randomToken().slice(0,12);
  const payload:ProtectedDeliveryPrivate={id:data.requestId,createdAt:now,updatedAt:now,platform:data.title,client:client.title,whatsapp:phone,username:"",password:"",link:"",notes:lines,images:[],attachment:null,expiresAt:new Date(Date.now()+7*86400000).toISOString(),maxViews:null,viewCount:0,lastViewedAt:null,status:"active",imageCount:0,protectedWithPassword:true,history:[{at:now,kind:"created",detail:"Combo desde inventario"}],accessPassword,token};
  document=await ds.encryptPayload(payload);url=getPublicConnection().appOrigin+"/e/"+data.requestId+"?t="+encodeURIComponent(token);reply="Documento: "+url+"\nContraseña: "+accessPassword;
 }
 reply+=transferReferenceMessage(client.clientReference);
 const payload=await ds.encryptPayload({clientId:client.id,platform:data.title,amount:String(total),message:stock.map(s=>s.platform).join(" · "),reply,deliveryUrl:url,comboStockIds:JSON.stringify(ids),comboComposition:composition,deliveredOn:today,pendingOrderId:data.pendingOrderId,
  comboServices:JSON.stringify(stock.map(unit => ({
    id:unit.id, platform:unit.platform, months:unit.durationMonths, gift:items.get(unit.id)?.gift,
    expires:unit.startsOnSale ? customerExpiryAtDelivery(today,unit.durationMonths) : unit.expiresOn,
  }))) });
 const params={p_request:data.requestId,p_client:client.id,p_client_version:client.version,p_name:client.title,p_phone:phone,p_title:data.title,p_kind:data.kind,p_items:data.items,p_payload:payload,p_document:document};
 const {error:assignError}=data.pendingOrderId
   ? await db.rpc("ma2_assign_catalog_combo", {...params,p_order:data.pendingOrderId})
   : await db.rpc("ma2_assign_stock_combo_wallet",params);
 if(assignError)throw new Error(assignError.message||"No se pudo asignar el combo");
 const saved=await ops.readRecord(data.requestId);
 return {id:saved.id,text:saved.data.reply||"",url:saved.data.deliveryUrl||""};
});
export const comboCopyCredentials=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({id:z.string().uuid()}).parse(v)).handler(async({data})=>{
 await gate(data.code);
 const record=await (await import("@/lib/workspace/operations.server")).readRecord(data.id);
 if(record.module!=="requests"||record.status!=="completed"||!record.data.comboStockIds)throw new Error("Combo no disponible");
 const ops=await import("@/lib/workspace/operations.server");
 const { phoneNumber }=await import("@/lib/workspace/model");
 const client=await ops.readRecord(record.data.clientId);
 const ids: string[]=JSON.parse(record.data.comboStockIds);
 const services = new Map(comboServices(record).map(service => [service.id, service]));
 const {data:rows,error}=await ops.opsDB().from("stock_items").select("*").in("id",ids).is("business_id",null);
 if(error||!rows)throw new Error("No se pudieron consultar las credenciales.");
 const {rowToStock}=await import("./stock.server");
 const units = await Promise.all(rows.map(rowToStock));
 const phone = phoneNumber(client.data.whatsapp || "");
 const eligible = units.filter(unit => {
   if (!unit.username || !unit.password || unit.status === "available" || isStockClosure(unit.renewalStatus)) return false;
   if (unit.relatedOrderId === record.id) return true;
   const service = services.get(unit.id);
   return Boolean(phone && phoneNumber(unit.clientWhatsapp) === phone && service?.originalDelivered &&
     service.originalDelivered === unit.deliveredOn && (service.originalOrder || "") === unit.relatedOrderId);
 });
 if(!eligible.length)throw new Error("No hay accesos asignados a este cliente en el combo.");
 return eligible.map(stockCredentialsText).join("\n\n");
});

const historicalItem = z.object({
  stockId: z.string().uuid().optional(),
  platform: z.string().trim().min(1).max(100),
  kind: z.enum(["profile", "complete"]),
  months: z.number().int().min(1).max(36),
  expires: z.string().date(),
  username: z.string().trim().max(250),
  password: z.string().max(1000),
  profileName: z.string().trim().max(100),
  pin: z.string().trim().max(20),
  gift: z.boolean(),
}).refine(item => Boolean(item.stockId || (item.username && item.password)), "Completa las credenciales de cada cuenta nueva.");

async function historicalClient(id: string) {
  const ops = await import("@/lib/workspace/operations.server");
  const client = await ops.readRecord(id);
  const { validWhatsApp, phoneNumber } = await import("@/lib/workspace/model");
  if (client.module !== "clients" || client.status !== "active" ||
      (client.data.shopId && client.data.shopId !== "main") || !validWhatsApp(client.data.whatsapp || "")) {
    throw new Error("Selecciona un cliente de MA² con WhatsApp válido.");
  }
  return { client, phone: phoneNumber(client.data.whatsapp) };
}

export const historicalComboChoices = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.extend({ clientId: z.string().uuid().optional() }).parse(value))
  .handler(async ({ data }) => {
    await gate(data.code);
    const { opsDB } = await import("@/lib/workspace/operations.server");
    const phone = data.clientId ? (await historicalClient(data.clientId)).phone : "";
    const result = await opsDB().rpc("ma2_historical_combo_choices", { p_phone: phone });
    if (result.error) throw new Error("No se pudieron consultar las cuentas.");
    return (result.data as {
      id: string; platform: string; stock_kind: "profile" | "complete"; duration_months: number;
      expires_on: string | null; username: string; profile_name: string | null; already_delivered: boolean;
    }[]).map(row => ({ id: row.id, platform: row.platform, kind: row.stock_kind, months: row.duration_months,
      expires: row.expires_on, username: row.username, profileName: row.profile_name || "",
      existing: row.already_delivered }));
  });

export const registerHistoricalStockPackage = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.extend({
    requestId: z.string().uuid(), clientId: z.string().uuid(), title: z.string().trim().min(2).max(140),
    delivered: z.string().date(), sale: z.number().int().min(0).max(100_000_000), items: z.array(historicalItem).min(2).max(20),
  }).parse(value))
  .handler(async ({ data }) => {
    await gate(data.code);
    const { client, phone } = await historicalClient(data.clientId);
    const [{ opsDB, readRecord }, encryption, { rowToStock }, { createHash }] = await Promise.all([
      import("@/lib/workspace/operations.server"), import("@/lib/deliveries/deliveries.server"),
      import("./stock.server"), import("node:crypto"),
    ]);
    const db = opsDB();
    const picked = data.items.flatMap(item => item.stockId ? [item.stockId] : []);
    if (new Set(picked).size !== picked.length) throw new Error("No repitas la misma cuenta.");
    const digest = createHash("sha256").update(JSON.stringify([client.id, data.title, data.delivered, data.sale, data.items])).digest("hex");
    const existing = await readRecord(data.requestId).catch(() => null);
    if (existing) {
      if (existing.data.clientId === client.id && existing.data.comboRetry === digest) return { id: existing.id };
      throw new Error("Solicitud ya utilizada.");
    }
    const found = picked.length ? await db.from("stock_items").select("*").is("business_id", null).in("id", picked) : {data: [], error: null};
    if (found.error || found.data?.length !== picked.length) throw new Error("Una cuenta ya no está disponible.");
    const existingById = new Map((await Promise.all((found.data ?? []).map(rowToStock))).map(unit => [unit.id, unit]));
    const priorIds = [...new Set([...existingById.values()].flatMap(unit =>
      unit.status !== "available" && z.string().uuid().safeParse(unit.relatedOrderId).success ? [unit.relatedOrderId] : [],
    ))];
    const priorRecords = new Map(await Promise.all(priorIds.map(async id => [id, await readRecord(id).catch(() => null)] as const)));
    const services = [];
    const rows = [];
    for (const item of data.items) {
      const current = item.stockId ? existingById.get(item.stockId) : undefined;
      const alreadyDelivered = Boolean(current?.deliveredOn && current.status !== "available");
      const prior = current && alreadyDelivered ? priorRecords.get(current.relatedOrderId) : undefined;
      if (prior?.data.comboStockIds) throw new Error("Una cuenta ya está vinculada a otro combo.");
      if (prior?.data.clientId && prior.data.clientId !== client.id) throw new Error("Una cuenta pertenece a otro cliente.");
      const id = current?.id ?? crypto.randomUUID();
      const platform = current?.platform ?? item.platform;
      const expires = alreadyDelivered && current?.expiresOn ? current.expiresOn : item.expires;
      const months = alreadyDelivered && current ? current.durationMonths : item.months;
      services.push({ id, platform, expires, months, gift: item.gift, originalOrder: alreadyDelivered ? current?.relatedOrderId : undefined, originalDelivered: alreadyDelivered ? current?.deliveredOn : undefined });
      rows.push({ id, existing: Boolean(current), version: current?.updatedAt, platform,
        kind: current?.stockKind ?? item.kind, expires, months, gift: item.gift, username: item.username,
        profile_name: item.profileName, pin: item.pin,
        password_cipher: current ? undefined : await encryption.encryptPayload({ password: item.password }),
      });
    }
    const payload = await encryption.encryptPayload({
      clientId: client.id, platform: data.title, amount: String(data.sale / 100), deliveredOn: data.delivered,
      message: services.map(service => service.platform).join(" · "),
      comboStockIds: JSON.stringify(services.map(service => service.id).sort()),
      comboServices: JSON.stringify(services), comboRetry: digest,
    });
    const { error } = await db.rpc("ma2_register_combo_delivered", {
      p_request: data.requestId, p_client: client.id, p_version: client.version, p_name: client.title,
      p_phone: phone, p_title: data.title, p_delivered: data.delivered, p_sale: data.sale,
      p_items: rows, p_payload: payload, p_retry: digest,
    });
    if (error) throw Error(error.code === "P0001" ? error.message : "No se pudo guardar el paquete.");
    return { id: data.requestId };
  });

export const comboRename = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.extend({ id: z.string().uuid(), version: z.number().int(), title: z.string().trim().min(2).max(140) }).parse(value))
  .handler(async ({ data }) => {
    await gate(data.code);
    const ops = await import("@/lib/workspace/operations.server");
    const record = await ops.readRecord(data.id);
    if (record.module !== "requests" || record.status !== "completed" || !record.data.comboStockIds || record.version !== data.version) {
      throw new Error("La entrega cambió. Actualiza antes de editar.");
    }
    await ops.changeRecord(record, { title: data.title, data: { ...record.data, platform: data.title } });
  });
