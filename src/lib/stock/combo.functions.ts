import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import type {ProtectedDeliveryPrivate} from "@/lib/deliveries/types";
const auth=z.object({code:z.string().min(4).max(1000)});
const kind = z.enum(["profile", "complete", "mixed"]);
const comboUnit = z.object({
  id: z.string().uuid(),
  version: z.string().datetime({ offset: true }),
  price: z.number().finite().min(0).max(1000000),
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
  password_cipher: string;
  support_case_id: string | null;
  renewal_status: string | null;
};
async function gate(code:string){await (await import("@/lib/notify/notify.server")).requireAdminCode(code);}
export const comboStockLoad=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({kind}).parse(v)).handler(async({data})=>{
 await gate(data.code);
 const db=(await import("@/lib/workspace/operations.server")).opsDB();
 const { data: rows, error } = await db.from("stock_items")
   .select("id,platform,stock_kind,account_type,parent_stock_id,duration_months,sale_price,expires_on,provider_expires_on,status,updated_at,username,password_cipher,support_case_id,renewal_status")
   .is("business_id", null).order("platform");
 if (error) throw new Error("No se pudo consultar el stock");
 const inventory = (rows ?? []) as ComboInventoryRow[];
 const parents = new Set(inventory.map(row => row.parent_stock_id));
 const byId = new Map(inventory.map(row => [row.id, row]));
 const today = (await import("./duration")).businessToday();
 const prices = new Map((await (await import("@/lib/customer/pricing.server")).savedPrices()).map(row => [row.product_key, row]));
 const { pricingKey } = await import("@/lib/customer/pricing");
 return inventory.filter(row => {
   const providerDate = row.provider_expires_on || (row.parent_stock_id && byId.get(row.parent_stock_id)?.provider_expires_on);
   return row.status === "available" && row.username && row.password_cipher && !row.support_case_id &&
     row.renewal_status !== "Pendiente de recuperación" &&
     (data.kind === "mixed" || row.stock_kind === data.kind) &&
     row.account_type !== "split_parent" && !parents.has(row.id) &&
     (!row.expires_on || row.expires_on >= today) && (!providerDate || providerDate >= today);
 }).map(row => ({
   id: String(row.id), platform: String(row.platform), type: String(row.account_type),
   stockKind: row.stock_kind === "profile" ? "profile" as const : "complete" as const,
   months: Number(row.duration_months), expires: row.expires_on as string | null,
   version: String(row.updated_at), price: Number(row.sale_price) > 0 ? Number(row.sale_price)
     : Number(prices.get(pricingKey(row.platform, row.stock_kind, row.duration_months))?.retail_cents || 0) / 100,
 }));
});
export const comboAssign=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({requestId:z.string().uuid(),clientId:z.string().uuid(),title:z.string().trim().min(2).max(140),kind,protected:z.boolean(),items:z.array(comboUnit).min(2).max(20)}).parse(v)).handler(async({data})=>{
 await gate(data.code);
 const ops=await import("@/lib/workspace/operations.server"),ds=await import("@/lib/deliveries/deliveries.server"),db=ops.opsDB();
 const client=await ops.readRecord(data.clientId);
 if(client.module!=="clients"||client.status!=="active"||(client.data.shopId&&client.data.shopId!=="main"))throw new Error("Cliente no disponible");
 if(!(await import("@/lib/workspace/model")).validWhatsApp(client.data.whatsapp||""))throw new Error("Actualiza el WhatsApp del cliente antes de entregar el combo.");
 const {validFullName,validClientEmail,transferReferenceMessage}=await import("@/lib/workspace/model");
 if(!validFullName(client.title)||!validClientEmail(client.data.email||""))throw new Error("Completa el nombre y correo del cliente en Clientes antes de entregar el combo.");
 const items = new Map(data.items.map(unit => [unit.id, unit]));
 const ids = [...items.keys()].sort();
 if (ids.length !== data.items.length) throw new Error("No repitas una cuenta");
 const composition = JSON.stringify(ids.map(id => {
   const unit = items.get(id)!;
   return [id, Math.round(unit.price * 100), unit.gift];
 }));
 const existing=await ops.readRecord(data.requestId).catch(()=>null);
 if(existing){if(existing.module!=="requests"||existing.data.clientId!==client.id||existing.data.comboStockIds!==JSON.stringify(ids)||(existing.data.comboComposition && existing.data.comboComposition!==composition))throw new Error("Solicitud ya utilizada");return {id:existing.id,text:existing.data.reply||"",url:existing.data.deliveryUrl||""};}
 const {data:raw,error}=await db.from("stock_items").select("*").in("id",ids).is("business_id",null);
 if(error||raw?.length!==ids.length)throw new Error("No se encontraron todas las cuentas");
 const stock=await Promise.all(raw.map((r:any)=>(import("./stock.server")).then(s=>s.rowToStock(r))));
 const { businessToday, customerExpiryAtDelivery } = await import("./duration");
 const { deliveryDateLabel } = await import("./delivery-sort");
 const today = businessToday();
 if (stock.some(unit => unit.status !== "available" || (data.kind !== "mixed" && unit.stockKind !== data.kind) ||
     !unit.username || !unit.password || unit.updatedAt !== items.get(unit.id)?.version ||
     Boolean(unit.expiresOn && unit.expiresOn < today))) {
   throw new Error("Una cuenta ya no está disponible. Actualiza el inventario.");
 }
 const lines = stock.map(unit => {
   const expiry = unit.startsOnSale ? customerExpiryAtDelivery(today, unit.durationMonths) : unit.expiresOn;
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
  document=await ds.encryptPayload(payload);url="https://martgor.shop/e/"+data.requestId+"?t="+encodeURIComponent(token);reply="Documento: "+url+"\nContraseña: "+accessPassword;
 }
 reply+=transferReferenceMessage(client.clientReference);
 const payload=await ds.encryptPayload({clientId:client.id,platform:data.title,amount:String(total),message:stock.map(s=>s.platform).join(" · "),reply,deliveryUrl:url,comboStockIds:JSON.stringify(ids),comboComposition:composition});
 const {error:assignError}=await db.rpc("ma2_assign_stock_combo_wallet",{p_request:data.requestId,p_client:client.id,p_client_version:client.version,p_name:client.title,p_phone:phone,p_title:data.title,p_kind:data.kind,p_items:data.items,p_payload:payload,p_document:document});
 if(assignError)throw new Error(assignError.message||"No se pudo asignar el combo");
 const saved=await ops.readRecord(data.requestId);
 return {id:saved.id,text:saved.data.reply||"",url:saved.data.deliveryUrl||""};
});
export const comboCopyCredentials=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({id:z.string().uuid()}).parse(v)).handler(async({data})=>{
 await gate(data.code);
 const record=await (await import("@/lib/workspace/operations.server")).readRecord(data.id);
 if(record.module!=="requests"||record.status!=="completed"||!record.data.comboStockIds)throw new Error("Combo no disponible");
 if(!record.data.deliveryUrl)return record.data.reply||"";
 const ds=await import("@/lib/deliveries/deliveries.server"),row=await ds.getDeliveryRow(record.id);
 if(!row)throw new Error("Documento no disponible");
 const doc=await ds.decryptPayload<ProtectedDeliveryPrivate>(String(row.detail||""));
 return doc.notes;
});

const historicalDate = z.string().date();
const historicalAmount = z.number().int().min(0).max(100_000_000);
export const registerHistoricalStockPackage = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.extend({
    clientId: z.string().uuid(),
    bought: historicalDate,
    delivered: historicalDate,
    expires: historicalDate,
    cost: historicalAmount,
    sale: historicalAmount,
    items: z.array(z.object({
      platform: z.string().trim().min(1).max(100),
      username: z.string().trim().email().max(250),
      password: z.string().min(1).max(1000),
    })).length(2),
  }).parse(value))
  .handler(async ({ data }) => {
    await gate(data.code);
    const [ops, encryption, model] = await Promise.all([
      import("@/lib/workspace/operations.server"),
      import("@/lib/deliveries/deliveries.server"),
      import("@/lib/workspace/model"),
    ]);
    const client = await ops.readRecord(data.clientId);
    const phone = client.data.whatsapp || "";
    if (client.module !== "clients" || client.status !== "active" ||
        (client.data.shopId && client.data.shopId !== "main") || !model.validWhatsApp(phone)) {
      throw new Error("Selecciona una ficha vigente con WhatsApp válido.");
    }

    const accounts = [...data.items].sort((a, b) => a.username.toLowerCase().localeCompare(b.username.toLowerCase()));
    if (accounts[0].username.toLowerCase() === accounts[1].username.toLowerCase()) {
      throw new Error("Las dos cuentas deben ser distintas.");
    }
    const { createHash } = await import("node:crypto");
    const hex = createHash("sha256").update(JSON.stringify([
      "historical-stock-package", client.id, accounts.map(account => account.username.toLowerCase()),
    ])).digest("hex").slice(0, 32);
    const request = [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
    const title = accounts.map(account => account.platform).join(" + ").slice(0, 140);
    const items = await Promise.all(accounts.map(async account => ({
      id: crypto.randomUUID(),
      platform: account.platform,
      username: account.username,
      password_cipher: await encryption.encryptPayload({ password: account.password }),
    })));
    const payload = await encryption.encryptPayload({
      clientId: client.id,
      platform: title,
      amount: String(data.sale / 100),
      message: "Paquete entregado el " + data.delivered,
      comboStockIds: JSON.stringify(items.map(item => item.id).sort()),
      reply: accounts.map(account =>
        [account.platform, "Usuario: " + account.username, "Contraseña: " + account.password].join("\n")
      ).join("\n\n"),
    });
    const { error } = await ops.opsDB().rpc("ma2_register_historical_stock_package", {
      p_request: request, p_client: client.id, p_version: client.version, p_name: client.title,
      p_phone: phone, p_title: title, p_bought: data.bought, p_delivered: data.delivered,
      p_expires: data.expires, p_cost: data.cost, p_sale: data.sale, p_items: items, p_payload: payload,
    });
    if (error) throw Error(error.code === "P0001" ? error.message : "No se pudo guardar el paquete.");
    return { id: request };
  });
