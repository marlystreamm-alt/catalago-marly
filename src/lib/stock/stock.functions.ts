import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { stockDeliveryAccess } from "./delivery-panel";
import type { StockItem } from "./types";
import { packageCredentials, validatePackage, duplicateRegistration } from "./registration";
import { duplicateComplete } from "./duplicate";
import { businessToday } from "./duration";
import { STOCK_SALE_PAYMENT_METHODS } from "@/lib/workspace/finance";
const code=z.string().min(4); const token=z.string().min(10);
const packageAccessSchema=z.object({platform:z.string().trim().min(1).max(100),username:z.string().trim().min(1).max(250),password:z.string().min(1).max(1000),profilePin:z.string().max(100).optional()});
const itemSchema=z.object({ packageAccesses:z.array(packageAccessSchema).min(2).max(10).optional(), durationMonths:z.number().int().min(1).max(36).default(1), startsOnSale:z.boolean().default(false),  id:z.string().default(""), platform:z.string().min(1).max(100), accountType:z.string().max(100).default(""), stockKind:z.enum(["complete","profile"]).default("complete"), parentStockId:z.string().uuid().nullable().default(null), username:z.string().max(250).default(""), password:z.string().max(1000).default(""), profilePin:z.string().max(100).default(""), profileName:z.string().trim().max(100).optional(), providerExpiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), panelUrl:z.string().max(2000).default(""), panelUsername:z.string().max(250).default(""), panelPassword:z.string().max(1000).default(""), provider:z.string().max(160).default(""), catalogRef:z.string().max(160).default(""), clientName:z.string().max(160).default(""), clientWhatsapp:z.string().max(40).default(""), status:z.enum(["available","assigned","expiring","expired","client_replacement","provider_replacement","review"]).default("available"), acquiredOn:z.string().nullable().default(null), deliveredOn:z.string().nullable().default(null), expiresOn:z.string().nullable().default(null), notes:z.string().max(3000).default(""), cost:z.number().finite().min(0).nullable().default(null), salePrice:z.number().min(0).default(0), relatedOrderId:z.string().max(200).default(""), renewalStatus:z.string().max(60).default(""), renewalNotifiedAt:z.string().nullable().default(null), protectedDeliveryId:z.string().default("") });
function normalizeStockPackage(item:z.infer<typeof itemSchema>,previous?:StockItem) {
  if (previous?.accountType==="Paquete" && !previous.packageAccesses?.length) throw new Error("No se pudieron recuperar los accesos cifrados del paquete.");
  if (previous?.packageAccesses?.length) {
    if (item.platform!==previous.platform || item.stockKind!=="complete" || item.parentStockId)
      throw new Error("El paquete debe conservar su producto y sus accesos.");
    return {...item,accountType:"Paquete",username:previous.username,password:previous.password,packageAccesses:previous.packageAccesses};
  }
  if (!item.packageAccesses?.length) return item;
  if (item.id || item.stockKind!=="complete" || item.parentStockId || item.status!=="available" ||
      item.clientName || item.relatedOrderId || item.protectedDeliveryId || item.cost===null)
    throw new Error("Registra el paquete como una unidad disponible con costo total.");
  validatePackage(item.packageAccesses);
  return {...item,accountType:"Paquete",username:item.packageAccesses[0].username,password:packageCredentials(item.packageAccesses),
    profilePin:"",profileName:"",panelUrl:"",panelUsername:"",panelPassword:""};
}
async function adminGate(v:string){ const {requireAdminCode}=await import("@/lib/notify/notify.server"); await requireAdminCode(v); }
export const stockAdminDeletedList=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const result=await opsDB().rpc("ma2_deleted_stock_list");
  if(result.error) throw new Error(result.error.message);
  return result.data as {id:string;platform:string;deleted_at:string}[];
});
export const stockAdminRestoreDeleted=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid()}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const result=await opsDB().rpc("ma2_restore_deleted_stock",{p_version:data.id});
  if(result.error) throw new Error(result.error.message);
  return Number(result.data);
});
export const stockAdminList=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code}).parse(d)).handler(async({data}):Promise<StockItem[]>=>{await adminGate(data.code); return (await import("./stock.server")).listStock(null);});
/** Only the authenticated main-store administrator receives these pair references. */
export const stockAdminPairRefs=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code}).parse(d)).handler(async({data}):Promise<import("./paired-inventory").ConfirmedPair[]>=>{
  await adminGate(data.code);
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const {data:rows,error}=await opsDB().rpc("ma2_stock_confirmed_pair_refs");
  if(error) throw new Error("No se pudo consultar los paquetes reservados. Actualiza el inventario.");
  return z.array(z.object({numero:z.number().int().positive(),tanda:z.number().int().positive(),disney:z.string().uuid(),vix:z.string().uuid(),pending:z.boolean()})).parse(rows);
});
export const stockAdminReleasedSales=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code}).parse(d)).handler(async({data}):Promise<StockItem[]>=>{
  await adminGate(data.code);
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const {rowToStock}=await import("./stock.server");
  const rows:StockItem[]=[];
  for(let from=0;;from+=1000){const result=await opsDB().from("ma2_released_stock_sales").select("*").is("business_id",null).order("id").range(from,from+999);if(result.error)throw new Error("No se pudo consultar el historial de ventas");for(const row of result.data||[])rows.push({...await rowToStock({...row,status:"expired",renewal_status:"Liberada"}),originalStockId:String(row.stock_id||"")});if((result.data?.length||0)<1000)break;}
  return rows;
});
export const stockAdminRenewal=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid(),version:z.string().min(1).max(100),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),moveId:z.string().uuid().optional()}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  return (await import("./stock.server")).updateMainRenewal(data.id,data.version,data.expiresOn,data.moveId);
});
export const stockAdminCorrectDeliveryExpiry = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({
    code, id: z.string().uuid(), version: z.string().min(1).max(100),
    expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(data))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    return (await import("./stock.server")).correctDeliveryExpiry(data.id, data.version, data.expiresOn);
  });
export const stockAdminReactivate=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid(),version:z.string().min(1).max(100),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  return (await import("./stock.server")).reactivateUnsoldStock(data.id,data.version,data.expiresOn);
});
export const stockAdminClientReference=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid()}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  return (await import("@/lib/customer/order-reference.server")).referenceForStock(data.id);
});
export const stockAdminSave=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,item:itemSchema}).parse(d)).handler(async({data})=>{await adminGate(data.code); const now=new Date().toISOString(); const srv=await import("./stock.server"); const existing=await srv.listStock(null); const previous=existing.find(row=>row.id===data.item.id); if(data.item.id&&!previous)throw new Error("Registro no disponible"); const normalized=normalizeStockPackage(data.item,previous); if(duplicateComplete(existing,{...normalized,businessId:null})) throw new Error("Ya existe una cuenta completa con ese correo en esta plataforma. Para agregar un perfil, selecciona Perfil individual."); const saved=await srv.saveStock({...normalized,businessId:null,createdAt:now,updatedAt:now} as StockItem); await (await import("./stock.server")).logStockHistory(saved.id,null,data.item.id?"editado":"agregado",`${saved.platform} · ${saved.username}`); return saved;});
export const stockAdminDelete=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid()}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  await (await import("./stock.server")).logStockHistory(data.id,null,"eliminado","Registro enviado a papelera");
  await (await import("./stock.server")).removeStock(data.id,null);
  let undoVersionId:string|null=null;
  try {
    const {opsDB}=await import("@/lib/workspace/operations.server");
    const snapshot=await opsDB().from("entity_versions").select("id")
      .eq("entity_type","stock_items").eq("entity_id",data.id).eq("action","delete")
      .is("business_id",null).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(!snapshot.error&&snapshot.data?.id) undoVersionId=String(snapshot.data.id);
  } catch {}
  return {ok:true as const,undoVersionId};
});
async function ownerCtx(t:string, feature?:string){ const m=await import("@/lib/menus/menus.server"); const ctx=await m.requireOwnerCtx(t); m.requireFeature(ctx.business,"stock_manager"); if(feature) m.requireFeature(ctx.business,feature as any); return ctx; }
export const stockOwnerList=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token}).parse(d)).handler(async({data}):Promise<StockItem[]>=>{const {business}=await ownerCtx(data.token); const rows=await (await import("./stock.server")).listStock(business.id); if(!business.features.stock_view_password) return rows.map(x=>({...x,password:"",panelPassword:"",profilePin:"",packageAccesses:undefined})); return rows;});
export const stockOwnerSave = createServerFn({method:"POST"})
  .validator((d:unknown)=>z.object({token,item:itemSchema}).parse(d))
  .handler(async({data})=>{
    const {business}=await ownerCtx(data.token,data.item.id ? "stock_edit" : "stock_add");
    const srv=await import("./stock.server");
    const existing=await srv.listStock(business.id);
    const previous=existing.find(item=>item.id===data.item.id);
    if(data.item.id&&!previous)throw new Error("Registro no disponible.");
    const item:Omit<StockItem,"createdAt"|"updatedAt">={
      ...normalizeStockPackage(data.item,previous),businessId:business.id,
      // Order and document links are assigned only by their server-side delivery operations.
      protectedDeliveryId:previous?.protectedDeliveryId||"",
      relatedOrderId:previous?.relatedOrderId||"",
      ...(business.strictModules&&!business.features.stock_assign ? {
        ...(previous ? {status:previous.status} : {status:"available" as const}),
        clientName:previous?.clientName||"",clientWhatsapp:previous?.clientWhatsapp||"",
        deliveredOn:previous?.deliveredOn||null,
      }:{}),
      ...(previous&&!business.features.stock_view_password ? {
        password:previous.password,panelPassword:previous.panelPassword,profilePin:previous.profilePin,
      }:{}),
    };
    if(duplicateComplete(existing,item))throw new Error("Ya existe una cuenta completa con ese correo en esta plataforma.");
    const saved=await srv.saveStock(item);
    await srv.logStockHistory(saved.id,business.id,data.item.id?"editado":"agregado",saved.platform);
    return business.features.stock_view_password ? saved : {...saved,password:"",panelPassword:"",profilePin:"",packageAccesses:undefined};
  });
export const stockOwnerDelete=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token,id:z.string().uuid()}).parse(d)).handler(async({data})=>{const {business}=await ownerCtx(data.token,"stock_delete"); await (await import("./stock.server")).logStockHistory(data.id,business.id,"eliminado","Registro eliminado"); await (await import("./stock.server")).removeStock(data.id,business.id); return {ok:true as const};});

const batchSchema=z.array(itemSchema).min(1).max(100);
async function createStockBatch(businessId:string|null, input:z.infer<typeof itemSchema>[]) {
  const srv=await import("./stock.server");
  const existing=await srv.listStock(businessId);
  const reviewed:Omit<StockItem,"createdAt"|"updatedAt">[]=[];
  for(const [index,raw] of input.entries()){
    if(raw.id||raw.parentStockId||raw.status!=="available"||raw.clientName||raw.relatedOrderId||raw.protectedDeliveryId)
      throw new Error("Solo se pueden agregar cuentas nuevas al inventario.");
    const item={...normalizeStockPackage(raw),id:"draft-"+index,businessId};
    if(!item.username.trim()||(!item.password.trim()&&!/^https:\/\/aka\.ms\/\S+$/i.test(item.username)))
      throw new Error("Hay un acceso incompleto en el lote.");
    if(duplicateRegistration([...existing,...reviewed],item))
      throw new Error("El lote contiene un acceso duplicado. No se guardó nada.");
    reviewed.push(item);
  }
  const saved=await srv.insertStockBatch(reviewed.map(item=>({...item,id:""})));
  // Database audit trigger preserves insert history; this secondary history cannot turn a committed insert into a failed sale.
  await Promise.allSettled(saved.map(item=>srv.logStockHistory(item.id,businessId,"agregado",item.platform)));
  return saved;
}
export const stockAdminBatchSave=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,items:batchSchema}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);return createStockBatch(null,data.items);
});
export const stockOwnerBatchSave=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token,items:batchSchema}).parse(d)).handler(async({data})=>{
  const {business}=await ownerCtx(data.token,"stock_add");
  const saved=await createStockBatch(business.id,data.items);
  return business.features.stock_view_password?saved:saved.map(x=>({...x,password:"",panelPassword:"",profilePin:"",packageAccesses:undefined}));
});
const attachmentSchema=z.object({name:z.string().min(1).max(240),type:z.string().max(160).default("application/octet-stream"),dataUrl:z.string().max(8_000_000)}).nullable().default(null);
const deliverySchema=z.object({ images:z.array(z.string().max(1_800_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)).max(2).default([]), itemId:z.string().uuid(), clientId:z.string().uuid().optional(), clientName:z.string().max(160).default(""), clientWhatsapp:z.string().max(40).default(""),clientEmail:z.string().max(254).optional(), acceptIncomplete:z.boolean().default(false), stockExpiresOn:z.string().nullable().default(null), accessPassword:z.string().max(200).default(""), expiresAt:z.string().datetime(), maxViews:z.number().int().min(1).max(1000).nullable(), notes:z.string().max(2000).default(""), salePrice:z.number().min(0).default(0), relatedOrderId:z.string().max(200).default(""), attachment:attachmentSchema });
async function makeDelivery(item:StockItem, clientName:string, clientWhatsapp:string, accessPassword:string, expiresAt:string,maxViews:number|null,notes:string,businessId:string|null,attachment:{name:string;type:string;dataUrl:string}|null,images:string[] = []){ const ds=await import("@/lib/deliveries/deliveries.server"); const now=new Date().toISOString(); const tokenValue=ds.randomToken(); const payload:any={ id:crypto.randomUUID(),businessId,createdAt:now,updatedAt:now,platform:item.platform,client:clientName,whatsapp:clientWhatsapp,...stockDeliveryAccess(item),accessPassword,protectedWithPassword:Boolean(accessPassword),notes:notes||item.notes||(businessId?"":"⚠️ Soporte únicamente al número de WhatsApp 8443852364, evita perder garantía."),images,attachment,imageCount:images.length,expiresAt,maxViews,viewCount:0,lastViewedAt:null,status:"active",token:tokenValue,history:[{at:now,kind:"created",detail:"Entrega creada desde Gestor de stock"}]}; const ins=await ds.insertDelivery(payload); payload.id=ins.id; payload.createdAt=ins.createdAt; await ds.saveDeliveryRow(ins.id,payload); return {id:ins.id,token:tokenValue,whatsapp:clientWhatsapp,client:clientName,platform:item.platform}; }
export const stockAdminDeliver = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({
    code, ...deliverySchema.shape,
    requestId: z.string().uuid().optional(),
    deferDocument: z.boolean().optional(),
    paymentMethod: z.enum(STOCK_SALE_PAYMENT_METHODS).optional(),
  }).parse(data))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    if (!(await import("@/lib/workspace/model")).validWhatsApp(data.clientWhatsapp)) throw new Error("WhatsApp obligatorio con lada");
    if (data.relatedOrderId.trim()) return (await import("./linked-delivery.server")).deliverLinkedOrder(data);
    if (!data.requestId) throw new Error("Actualiza el panel antes de registrar la entrega.");
    return (await import("./manual-wallet-delivery.server")).deliverManualWithWallet({ ...data, requestId: data.requestId });
  });
export const stockOwnerDeliver=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token,...deliverySchema.shape}).parse(d)).handler(async({data})=>{const ctx=await ownerCtx(data.token,"stock_assign"); if(!(await import("@/lib/workspace/model")).validWhatsApp(data.clientWhatsapp))throw new Error("WhatsApp obligatorio con lada"); const m=await import("@/lib/menus/menus.server"); m.requireFeature(ctx.business,"protected_deliveries"); const s=await import("./stock.server"); const inventory=await s.listStock(ctx.business.id); const item=inventory.find(x=>x.id===data.itemId); if(!item) throw new Error("Registro no encontrado"); if(item.accountType==="split_parent"||inventory.some(x=>x.parentStockId===item.id)) throw new Error("Asigna uno de los perfiles de la cuenta dividida."); const {deliverAvailableStock}=await import("./manual-delivery.server"); return deliverAvailableStock(item,data,()=>makeDelivery(item,data.clientName,data.clientWhatsapp,data.accessPassword,data.expiresAt,data.maxViews,data.notes,ctx.business.id,data.attachment,data.images));});

export const stockAdminHistory=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid()}).parse(d)).handler(async({data})=>{await adminGate(data.code); return (await import("./stock.server")).listStockHistory(data.id,null);});
export const stockOwnerHistory=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token,id:z.string().uuid()}).parse(d)).handler(async({data})=>{const {business}=await ownerCtx(data.token); return (await import("./stock.server")).listStockHistory(data.id,business.id);});

export const stockAdminProtectedLink=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid()}).parse(d)).handler(async({data})=>{await adminGate(data.code); const s=await import("./stock.server"); const item=(await s.listStock(null)).find(x=>x.id===data.id); if(!item?.protectedDeliveryId) throw new Error("Esta cuenta no tiene documento protegido"); const ds=await import("@/lib/deliveries/deliveries.server"); const row=await ds.getDeliveryRow(item.protectedDeliveryId); if(!row) throw new Error("Documento protegido no encontrado"); const payload=await ds.decryptPayload<any>(String(row["detail"]||"")); if(payload.pendingSetup)throw new Error("Primero crea el documento desde 📝 en el pedido"); return {id:item.protectedDeliveryId,token:String(payload.token||""),status:String(payload.status||"active")};});
export const stockOwnerProtectedLink=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token,id:z.string().uuid()}).parse(d)).handler(async({data})=>{const {business}=await ownerCtx(data.token,"protected_deliveries"); const s=await import("./stock.server"); const item=(await s.listStock(business.id)).find(x=>x.id===data.id); if(!item?.protectedDeliveryId) throw new Error("Esta cuenta no tiene documento protegido"); const ds=await import("@/lib/deliveries/deliveries.server"); const row=await ds.getDeliveryRow(item.protectedDeliveryId); if(!row) throw new Error("Documento protegido no encontrado"); const payload=await ds.decryptPayload<any>(String(row["detail"]||"")); if(payload.businessId!==business.id) throw new Error("Documento protegido no disponible."); return {id:item.protectedDeliveryId,token:String(payload.token||""),status:String(payload.status||"active")};});

const convertSchema=z.object({id:z.string().uuid(),count:z.number().int().min(1).max(10)});
const reviewSchema=z.object({id:z.string().uuid(),version:z.string().min(1).max(100),action:z.enum(["nonrenewal","release","expire","early_cancel"]),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),reason:z.string().trim().max(500).optional()});
export const stockAdminReview=createServerFn({method:"POST"}).validator((d:unknown)=>reviewSchema.extend({code}).superRefine((data,ctx)=>{if(data.action==="early_cancel"&&!data.reason?.trim())ctx.addIssue({code:"custom",path:["reason"],message:"Indica el motivo de la baja anticipada."});}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  return (await import("./stock.server")).reviewStock(data.id,null,data.version,data.action,data.expiresOn,data.reason);
});
export const stockOwnerReview=createServerFn({method:"POST"}).validator((d:unknown)=>reviewSchema.extend({token}).superRefine((data,ctx)=>{if(data.action==="early_cancel"&&!data.reason?.trim())ctx.addIssue({code:"custom",path:["reason"],message:"Indica el motivo de la baja anticipada."});}).parse(d)).handler(async({data})=>{
  const {business}=await ownerCtx(data.token,"stock_edit");
  return (await import("./stock.server")).reviewStock(data.id,business.id,data.version,data.action,data.expiresOn,data.reason);
});
export const stockAdminConvertProfiles=createServerFn({method:"POST"})
  .validator((d:unknown)=>convertSchema.extend({code}).parse(d))
  .handler(async({data})=>{await adminGate(data.code);return (await import("./stock.server")).convertStockProfiles(data.id,null,data.count);});
export const stockOwnerConvertProfiles=createServerFn({method:"POST"})
  .validator((d:unknown)=>convertSchema.extend({token}).parse(d))
  .handler(async({data})=>{const {business}=await ownerCtx(data.token,"stock_edit");await ownerCtx(data.token,"stock_add");return (await import("./stock.server")).convertStockProfiles(data.id,business.id,data.count);});

export const stockAdminVerifyFamily=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({
  code, root:z.string().uuid(), members:z.array(z.object({id:z.string().uuid(),version:z.string().min(1).max(100)})).min(1).max(50),
  active:z.boolean(),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reason:z.string().trim().max(500).optional(),earlyCancellation:z.boolean().optional(),
}).superRefine((data,ctx)=>{if(data.earlyCancellation&&!data.reason?.trim())ctx.addIssue({code:"custom",path:["reason"],message:"Indica el motivo de la baja colectiva."});}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  return (await import("./stock.server")).verifyStockFamily(data.root,data.members,data.active,data.expiresOn,data.reason,data.earlyCancellation??false);
});
export const stockAdminVerifyUnit = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({
    code, id: z.string().uuid(), version: z.string().min(1).max(100), active: z.boolean(),
    expiresOn: z.string().date().optional(), accessRecovered: z.boolean().default(false),
  }).parse(data))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    return (await import("./stock.server")).verifyStockUnit(data.id, data.version, data.active, data.expiresOn, null, data.accessRecovered);
  });

export const stockAdminRestoreComplete = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({
    code, id: z.string().uuid(), version: z.string().min(1).max(100), accessesRemoved: z.literal(true),
  }).parse(data))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    const { opsDB } = await import("@/lib/workspace/operations.server");
    const result = await opsDB().rpc("ma2_restore_complete_stock", { p_id: data.id, p_version: data.version });
    if (result.error) throw new Error(result.error.message);
  });

export const stockAdminMoveProfile = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({
    code, sourceId: z.string().uuid(), sourceVersion: z.string().min(1).max(100),
    targetId: z.string().uuid(), targetVersion: z.string().min(1).max(100), accessRemoved: z.literal(true),
  }).parse(data))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    const [stock, ops, documents] = await Promise.all([
      import("./stock.server"), import("@/lib/workspace/operations.server"), import("@/lib/deliveries/deliveries.server"),
    ]);
    const inventory = await stock.listStock(null);
    const source = inventory.find(item => item.id === data.sourceId);
    const target = inventory.find(item => item.id === data.targetId);
    if (!source || !target || source.updatedAt !== data.sourceVersion || target.updatedAt !== data.targetVersion) {
      throw new Error("El inventario cambió. Actualiza y revisa de nuevo.");
    }
    let previous: string | null = null;
    let next: string | null = null;
    if (source.protectedDeliveryId) {
      if (source.protectedDeliveryId !== source.relatedOrderId || inventory.some(item =>
        item.id !== source.id && item.protectedDeliveryId === source.protectedDeliveryId)) {
        throw new Error("La entrega agrupa varias cuentas o tiene un documento externo. Requiere revisión manual.");
      }
      const documentRow = await documents.getDeliveryRow(source.protectedDeliveryId);
      if (!documentRow?.detail) throw new Error("Falta el documento original.");
      previous = String(documentRow.detail);
      const doc = await documents.decryptPayload<import("@/lib/deliveries/types").ProtectedDeliveryPrivate>(previous);
      if (doc.status === "revoked") throw new Error("El documento original fue revocado.");
      const now = new Date().toISOString();
      const notes = doc.notes.replace(/^Perfil \/ PIN: [^\n]*\n?/m, "");
      next = await documents.encryptPayload({
        ...doc, username: target.username, password: target.password, updatedAt: now,
        notes: [target.profileName && "Perfil: " + target.profileName, target.profilePin && "PIN: " + target.profilePin, notes]
          .filter(Boolean).join("\n"),
        history: [...doc.history, { at: now, kind: "edited", detail: "Perfil reorganizado" }].slice(-100),
      });
    }
    const result = await ops.opsDB().rpc("ma2_move_profile_assignment", {
      p_source: data.sourceId, p_source_version: data.sourceVersion,
      p_target: data.targetId, p_target_version: data.targetVersion,
      p_original_document: previous, p_new_document: next,
    });
    if (result.error) throw new Error(result.error.message);
  });

// Kept for already opened cards. This action always means the subscription ended.
export const stockAdminNoRenewal=createServerFn({method:"POST"})
  .validator((d:unknown)=>z.object({code,id:z.string().uuid(),version:z.string().min(1).max(100)}).parse(d))
  .handler(async({data})=>{
    await adminGate(data.code);
    await (await import("./stock.server")).verifyStockUnit(data.id,data.version,false);
    return {released:false as const};
  });

export const stockOwnerVerifyUnit=createServerFn({method:"POST"})
  .validator((d:unknown)=>z.object({token,id:z.string().uuid(),version:z.string().min(1).max(100),active:z.boolean(),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).parse(d))
  .handler(async({data})=>{
    const {business}=await ownerCtx(data.token,"stock_edit");
    return (await import("./stock.server")).verifyStockUnit(data.id,data.version,data.active,data.expiresOn,business.id);
  });

export const stockOwnerRenewal=createServerFn({method:"POST"})
  .validator((d:unknown)=>z.object({token,id:z.string().uuid(),version:z.string().min(1).max(100),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).parse(d))
  .handler(async({data})=>{
    const {business}=await ownerCtx(data.token,"stock_edit");
    return (await import("./stock.server")).confirmStockRenewal(data.id,business.id,data.version,data.expiresOn);
  });

export const stockAdminMarkProviderSupport = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ code, id: z.string().uuid(), version: z.string().min(1).max(100) }).parse(data))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    return (await import("./stock.server")).markProviderSupport(data.id, data.version);
  });

export const packageAction=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({
 code,numero:z.number().int().positive(),ids:z.tuple([z.string().uuid(),z.string().uuid()]),
 versions:z.tuple([z.string().datetime({offset:true}),z.string().datetime({offset:true})]),
 access:z.array(z.object({username:z.string().trim().min(1).max(250),password:z.string().max(500)})).length(2).optional(),
 action:z.enum(["edit","renew"]),notes:z.array(z.string().max(1000)).length(2).optional(),
 expiry:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),move:z.string().uuid().optional()
}).parse(v)).handler(async({data:d})=>{
 await adminGate(d.code);
 const {opsDB}=await import("@/lib/workspace/operations.server");
 const cipher=await Promise.all((d.access??[]).map(async a=>a.password?await (await import("@/lib/deliveries/deliveries.server")).encryptPayload({password:a.password}):""));
 const {data,error}=await opsDB().rpc("ma2_package_action",{p_users:d.access?.map(a=>a.username)??[],p_cipher:cipher,p_number:d.numero,p_disney:d.ids[0],p_vix:d.ids[1],
 p_dversion:d.versions[0],p_vversion:d.versions[1],p_action:d.action,p_notes:d.notes??[],p_expiry:d.expiry??null,p_move:d.move??null});
 if(error||data!==true)throw Error("No se guardaron los cambios. Verifica la vigencia y actualiza el paquete.");
 return true;
});

export const pairWarranty=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({
 code, numero:z.number().int().positive(), ids:z.tuple([z.string().uuid(),z.string().uuid()]),
 versions:z.tuple([z.string().datetime({offset:true}),z.string().datetime({offset:true})]),
 target:z.string().uuid(),username:z.string().trim().min(1).max(250),password:z.string().min(1).max(500),
 cents:z.number().int().min(0).max(2147483647)
}).parse(v)).handler(async({data:d})=>{
 await adminGate(d.code);
 const {opsDB}=await import("@/lib/workspace/operations.server");
 const {encryptPayload}=await import("@/lib/deliveries/deliveries.server");
 const {decryptPayload}=await import("@/lib/deliveries/deliveries.server");
 const {replaceBlock}=await import("./warranty-text");
 const {rowToStock}=await import("./stock.server");
 const db=opsDB();
 const invalid=()=>new Error("Verifica el paquete y la entrega original.");
 if(!d.ids.includes(d.target))throw invalid();
 const {data:item}=await db.from("stock_items").select("*").eq("id",d.target).is("business_id",null).single();
 if(!item||!["assigned","provider_replacement"].includes(item.status))throw invalid();
 const unit=await rowToStock(item);
 const {data:order}=await db.from("ma2_ops_records").select("payload_cipher").eq("id",item.related_order_id).eq("module","requests").eq("status","completed").single();
 if(!order)throw invalid();
 const payload=await decryptPayload<Record<string,string>>(order.payload_cipher);
 const ids=JSON.parse(payload.comboStockIds);
 if(!Array.isArray(ids)||!d.ids.every(id=>ids.filter(x=>x===id).length===1))throw invalid();
 let previous="",next="";
 if(item.protected_delivery_id){
  if(item.protected_delivery_id!==item.related_order_id||!payload.deliveryUrl)throw invalid();
  const {data:doc}=await db.from("notification_log").select("detail").eq("id",item.protected_delivery_id).eq("channel","protected_delivery").is("delivery_business_id",null).single();
  if(!doc)throw invalid();
  previous=doc.detail;
  const record=await decryptPayload<Record<string,string>>(previous);
  if(record.id!==item.related_order_id||record.status!=="active")throw invalid();
  next=await encryptPayload({...record,notes:replaceBlock(record.notes,unit,d.username,d.password),updatedAt:new Date().toISOString()});
 }else{
  if(payload.deliveryUrl)throw invalid();
  next=await encryptPayload({...payload,reply:replaceBlock(payload.reply,unit,d.username,d.password)});
 }
 const {data,error}=await db.rpc("ma2_pair_replace",{p_order:order.payload_cipher,p_previous:previous,p_next:next,p_num:d.numero,p_d:d.ids[0],p_v:d.ids[1],
 p_target:d.target,p_dv:d.versions[0],p_vv:d.versions[1],p_user:d.username,
 p_cipher:await encryptPayload({password:d.password}),p_cents:d.cents});
 if(error||data!==true)throw Error("Verifica entrega, disponibilidad y versión del paquete.");
 return true;
});

export const pairExpenses=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({code}).parse(v)).handler(async({data:d})=>{
 await adminGate(d.code);
 const {opsDB}=await import("@/lib/workspace/operations.server");
 const {data,error,count}=await opsDB().from("ma2_pair_warranty").select("event_id,created_at,pair_number,stock_id,service,extra_cents",{count:"exact"}).order("created_at",{ascending:false});
 if(error||!data||count!==data.length)throw Error("Consulta incompleta");
 return data as {event_id:string;created_at:string;pair_number:number|null;stock_id:string;service:string;extra_cents:number}[];
});

/** Replace a single component of a native package without changing the assignment. */
export const nativePackageAccess=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({
 code,id:z.string().uuid(),version:z.string().datetime({offset:true}),action:z.enum(["edit","warranty"]),
 index:z.number().int().min(0).max(9),username:z.string().trim().min(1).max(250),password:z.string().max(1000),
 cents:z.number().int().min(0).max(2147483647).default(0)
}).parse(v)).handler(async({data:d})=>{
 await adminGate(d.code);
 const {opsDB}=await import("@/lib/workspace/operations.server");
 const {encryptPayload,decryptPayload}=await import("@/lib/deliveries/deliveries.server");
 const {rowToStock}=await import("./stock.server");
 const {registeredKeys}=await import("./registration");
 const {createHash}=await import("node:crypto");
 const db=opsDB(), err=()=>new Error("Verifica el paquete y la entrega antes de guardar.");
 const {data:row}=await db.from("stock_items").select("*").eq("id",d.id).is("business_id",null).single();
 if(!row||row.account_type!=="Paquete")throw err();
 const unit=await rowToStock(row);
 if(!unit.packageAccesses?.[d.index]||unit.updatedAt!==d.version)throw err();
 if(d.action==="warranty"&&!d.password)throw err();
 const old=unit.packageAccesses, before=packageCredentials(old);
 const target=old[d.index];
 const updated=old.map((a,i)=>i===d.index?{...a,username:d.username,password:d.password||a.password}:a);
 validatePackage(updated);
 if(updated.some(a=>/[\r\n]/.test(a.username)||/[\r\n]/.test(a.password)))throw err();
 const after=packageCredentials(updated);
 let order="",previous="",next="";
 const replace=(s:string)=>{if(typeof s!=="string"||s.split(before).length!==2)throw err();return s.replace(before,()=>after)};
 if(d.action==="warranty"){
  if(!row.related_order_id)throw err();
  const result=await db.from("ma2_ops_records").select("payload_cipher").eq("id",row.related_order_id).eq("module","requests").eq("status","completed").is("archived_at",null).single();
  if(!result.data)throw err();order=result.data.payload_cipher;
  const payload=await decryptPayload<Record<string,string>>(order);
  const combo=payload.comboStockIds?JSON.parse(payload.comboStockIds):[];
  if(payload.manualStockId!==d.id&&(!Array.isArray(combo)||combo.filter((x:unknown)=>x===d.id).length!==1))throw err();
  if(row.protected_delivery_id){
   if(String(row.protected_delivery_id)!==row.related_order_id)throw err();
   const doc=await db.from("notification_log").select("detail").eq("id",row.protected_delivery_id).eq("channel","protected_delivery").is("delivery_business_id",null).single();
   if(!doc.data)throw err();previous=doc.data.detail;
   const record=await decryptPayload<Record<string,unknown>>(previous);
   if(record.id!==row.related_order_id||!(record.status==="active"||(record.status==="suspended"&&record.pendingSetup===true)))throw err();
   if(record.password===before&&record.username===old[0].username)next=await encryptPayload({...record,username:updated[0].username,password:after,updatedAt:new Date().toISOString()});
   else next=await encryptPayload({...record,notes:replace(String(record.notes||"")),updatedAt:new Date().toISOString()});
  }else{
   if(payload.deliveryUrl)throw err();
   next=await encryptPayload({...payload,reply:replace(payload.reply)});
  }
 }
 const keys=registeredKeys({...unit,packageAccesses:updated}).map(k=>createHash("sha256").update(k.replaceAll("\u0000","\u001f")).digest("hex"));
 const result=await db.rpc("ma2_native_package_access",{p_id:d.id,p_version:d.version,p_action:d.action,p_service:target.platform,
 p_user:updated[0].username,p_cipher:await encryptPayload({password:after,packageAccesses:updated}),p_keys:keys,
 p_cents:d.cents,p_order:order,p_previous:previous,p_next:next});
 if(result.error||result.data!==true)throw err();
 return true;
});
