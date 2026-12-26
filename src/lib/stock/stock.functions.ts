import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { stockDeliveryAccess } from "./delivery-panel";
import type { StockItem } from "./types";
import { duplicateComplete } from "./duplicate";
import { businessToday } from "./duration";
import { STOCK_SALE_PAYMENT_METHODS } from "@/lib/workspace/finance";
const code=z.string().min(4); const token=z.string().min(10);
const itemSchema=z.object({ durationMonths:z.number().int().min(1).max(36).default(1), startsOnSale:z.boolean().default(false),  id:z.string().default(""), platform:z.string().min(1).max(100), accountType:z.string().max(100).default(""), stockKind:z.enum(["complete","profile"]).default("complete"), parentStockId:z.string().uuid().nullable().default(null), username:z.string().max(250).default(""), password:z.string().max(1000).default(""), profilePin:z.string().max(100).default(""), profileName:z.string().trim().max(100).optional(), providerExpiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), panelUrl:z.string().max(2000).default(""), panelUsername:z.string().max(250).default(""), panelPassword:z.string().max(1000).default(""), provider:z.string().max(160).default(""), catalogRef:z.string().max(160).default(""), clientName:z.string().max(160).default(""), clientWhatsapp:z.string().max(40).default(""), status:z.enum(["available","assigned","expiring","expired","client_replacement","provider_replacement","review"]).default("available"), acquiredOn:z.string().nullable().default(null), deliveredOn:z.string().nullable().default(null), expiresOn:z.string().nullable().default(null), notes:z.string().max(3000).default(""), cost:z.number().finite().min(0).nullable().default(null), salePrice:z.number().min(0).default(0), relatedOrderId:z.string().max(200).default(""), renewalStatus:z.string().max(60).default(""), renewalNotifiedAt:z.string().nullable().default(null), protectedDeliveryId:z.string().default("") });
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
export const stockAdminReleasedSales=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,referencesOnly:z.boolean().optional()}).parse(d)).handler(async({data}):Promise<StockItem[]>=>{
  await adminGate(data.code);
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const {rowToStock}=await import("./stock.server");
  const rows:StockItem[]=[];
  for(let from=0;;from+=1000){const result=await opsDB().from("ma2_released_stock_sales").select(data.referencesOnly?"id,stock_id,related_order_id":"*").is("business_id",null).order("id").range(from,from+999);if(result.error)throw new Error("No se pudo consultar el historial de ventas");for(const row of result.data||[])rows.push({...await rowToStock({...row,...(row.stock_snapshot || {}),status:"expired",renewal_status:"Liberada"}),originalStockId:String(row.stock_id||"")});if((result.data?.length||0)<1000)break;}
  return rows;
});
export const stockAdminRenewal=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,id:z.string().uuid(),version:z.string().min(1).max(100),expiresOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),moveId:z.string().uuid().optional(), payment:z.object({
  id:z.string().uuid(),account:z.string().uuid(),cents:z.number().int().min(1).max(100000000),paidOn:z.string().date(),
}).optional()}).parse(d)).handler(async({data})=>{
  await adminGate(data.code);
  return (await import("./stock.server")).updateMainRenewal(data.id,data.version,data.expiresOn,data.moveId,data.payment);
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
export const stockAdminSave=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({code,item:itemSchema}).parse(d)).handler(async({data})=>{await adminGate(data.code); const now=new Date().toISOString(); const srv=await import("./stock.server"); const existing=await srv.listStock(null); if(duplicateComplete(existing,{...data.item,businessId:null})) throw new Error("Ya existe una cuenta completa con ese correo en esta plataforma. Para agregar un perfil, selecciona Perfil individual."); const saved=await srv.saveStock({...data.item,businessId:null,createdAt:now,updatedAt:now} as StockItem); await (await import("./stock.server")).logStockHistory(saved.id,null,data.item.id?"editado":"agregado",`${saved.platform} · ${saved.username}`); return saved;});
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
export const stockOwnerList=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token}).parse(d)).handler(async({data}):Promise<StockItem[]>=>{const {business}=await ownerCtx(data.token); const rows=await (await import("./stock.server")).listStock(business.id); if(!business.features.stock_view_password) return rows.map(x=>({...x,password:"",panelPassword:"",profilePin:""})); return rows;});
export const stockOwnerSave = createServerFn({method:"POST"})
  .validator((d:unknown)=>z.object({token,item:itemSchema}).parse(d))
  .handler(async({data})=>{
    const {business}=await ownerCtx(data.token,data.item.id ? "stock_edit" : "stock_add");
    const srv=await import("./stock.server");
    const existing=await srv.listStock(business.id);
    const previous=existing.find(item=>item.id===data.item.id);
    if(data.item.id&&!previous)throw new Error("Registro no disponible.");
    const item:Omit<StockItem,"createdAt"|"updatedAt">={
      ...data.item,businessId:business.id,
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
    return business.features.stock_view_password ? saved : {...saved,password:"",panelPassword:"",profilePin:""};
  });
export const stockOwnerDelete=createServerFn({method:"POST"}).validator((d:unknown)=>z.object({token,id:z.string().uuid()}).parse(d)).handler(async({data})=>{const {business}=await ownerCtx(data.token,"stock_delete"); await (await import("./stock.server")).logStockHistory(data.id,business.id,"eliminado","Registro eliminado"); await (await import("./stock.server")).removeStock(data.id,business.id); return {ok:true as const};});

const attachmentSchema=z.object({name:z.string().min(1).max(240),type:z.string().max(160).default("application/octet-stream"),dataUrl:z.string().max(8_000_000)}).nullable().default(null);
const deliverySchema=z.object({ images:z.array(z.string().max(1_800_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)).max(2).default([]), itemId:z.string().uuid(), clientId:z.string().uuid().optional(), clientName:z.string().max(160).default(""), clientWhatsapp:z.string().max(40).default(""),clientEmail:z.string().max(254).optional(), acceptIncomplete:z.boolean().default(false), stockExpiresOn:z.string().nullable().default(null), accessPassword:z.string().max(200).default(""), expiresAt:z.string().datetime(), maxViews:z.number().int().min(1).max(1000).nullable(), notes:z.string().max(2000).default(""), salePrice:z.number().min(0).default(0), relatedOrderId:z.string().max(200).default(""), attachment:attachmentSchema });
async function makeDelivery(item:StockItem, clientName:string, clientWhatsapp:string, accessPassword:string, expiresAt:string,maxViews:number|null,notes:string,businessId:string|null,attachment:{name:string;type:string;dataUrl:string}|null,images:string[] = []){ const ds=await import("@/lib/deliveries/deliveries.server"); const now=new Date().toISOString(); const tokenValue=ds.randomToken(); const payload:any={ id:crypto.randomUUID(),businessId,createdAt:now,updatedAt:now,platform:item.platform,client:clientName,whatsapp:clientWhatsapp,...stockDeliveryAccess(item),accessPassword,protectedWithPassword:Boolean(accessPassword),notes:notes||item.notes||(businessId?"":"⚠️ Soporte únicamente al número de WhatsApp 8443852364, evita perder garantía."),images,attachment,imageCount:images.length,expiresAt,maxViews,viewCount:0,lastViewedAt:null,status:"active",token:tokenValue,history:[{at:now,kind:"created",detail:"Entrega creada desde Gestor de stock"}]}; const ins=await ds.insertDelivery(payload); payload.id=ins.id; payload.createdAt=ins.createdAt; await ds.saveDeliveryRow(ins.id,payload); return {id:ins.id,token:tokenValue,whatsapp:clientWhatsapp,client:clientName,platform:item.platform}; }
export const stockAdminDeliver = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({
    code, ...deliverySchema.shape,
    requestId: z.string().uuid().optional(),
    deferDocument: z.boolean().optional(),
    clientMonths: z.number().int().min(1).max(36).optional(),
    paymentMethod: z.enum(STOCK_SALE_PAYMENT_METHODS).optional(),
    receipt: z.discriminatedUnion("kind", [
      z.object({kind:z.literal("new"), account:z.string().uuid()}),
      z.object({kind:z.literal("existing"), moveId:z.string().uuid()}),
    ]).optional(),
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

export const stockAdminCancelAssignment=createServerFn({method:"POST"})
  .validator((d:unknown)=>z.object({code,accessRecovered:z.literal(true),id:z.string().uuid(),version:z.string().min(1).max(100)}).parse(d))
  .handler(async({data})=>{
    await adminGate(data.code);
    const {opsDB}=await import("@/lib/workspace/operations.server");
    const db=opsDB();
    const {data:item,error}=await db.from("stock_items").select("protected_delivery_id")
      .eq("id",data.id).is("business_id",null).eq("updated_at",data.version).single();
    if(error||!item) throw Error("Actualiza el inventario.");
    const doc=item.protected_delivery_id;
    const previous=doc ? await (await import("@/lib/deliveries/deliveries.server")).getDeliveryRow(doc) : null;
    let encrypted: string|null=null;
    let members: Record<string,string>|null=null;
    if(doc){
      const {data:rows,error:readError}=await db.from("stock_items")
        .select("id,business_id,updated_at,platform,account_type,username,password_cipher,profile_name,profile_pin,panel_url,panel_username,panel_password_cipher,client_name,client_whatsapp,related_order_id,protected_delivery_id")
        .eq("protected_delivery_id",doc).is("business_id",null);
      if(readError || !rows?.length || !previous) throw Error("Revisa la entrega.");
      const stock=await import("./stock.server");
      const ds=await import("@/lib/deliveries/deliveries.server");
      const payload=await ds.decryptPayload<import("../deliveries/types").ProtectedDeliveryPrivate>(String(previous.detail));
      if(payload.id!==doc || payload.businessId) throw Error("Revisa el documento.");
      if(rows.length===1 && (payload.notes.includes("\n\n") &&
         (payload.notes.includes("\nUsuario: ") || payload.history.some(h=>h.detail==="Combo desde inventario"))))
        throw Error("Revisa las unidades vinculadas.");
      if(rows.length>1){
        const {removeComboMember}=await import("./combo-block");
        const units=await Promise.all(rows.map(stock.rowToStock));
        members=Object.fromEntries(units.map(u=>[u.id,u.updatedAt]));
        encrypted=await ds.encryptPayload(removeComboMember(payload,units,data.id));
      }else{
        encrypted=await stock.stockRevocationPayload(doc,"Asignación cancelada",previous);
      }
    }
    const result=await db.rpc("ma2_cancel_assignment",{p_id:data.id,p_version:data.version,
      p_document:encrypted,p_previous:previous?.detail??null,p_members:members,p_access_recovered:data.accessRecovered});
    if(result.error||result.data!=="available")throw Error("Revisa la vigencia, los accesos compartidos y el estado de la asignación.");
    return true;
  });

export const stockAdminStillWorking = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({
    code, id: z.string().uuid(), version: z.string().min(1).max(100),
  }).parse(value))
  .handler(async ({ data }) => {
    await adminGate(data.code);
    const { opsDB } = await import("@/lib/workspace/operations.server");
    const { error } = await opsDB().rpc("ma2_stock_still_working", {
      p_id: data.id, p_version: data.version,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const stockAdminReactivateStored = createServerFn({method:"POST"})
  .validator((value:unknown)=>z.object({
    code,id:z.string().uuid(),version:z.string().min(1).max(100),
    username:z.string().trim().min(1).max(250),password:z.string().min(1).max(1000),
    provider:z.string().trim().max(160),months:z.number().int().min(1).max(36),day:z.string().date(),
    panelUrl:z.string().trim().max(2000),panelUsername:z.string().trim().max(250),panelPassword:z.string().max(1000),
    costCents:z.number().int().min(0).max(100000000),account:z.string().uuid().optional(),receipt:z.string().uuid(),
    accessRemoved:z.literal(true),
  }).parse(value))
  .handler(async ({data})=>{
    await adminGate(data.code);
    const [{opsDB},{expiresAfterMonths},{encryptPayload},{stockRevocationPayload}] = await Promise.all([
      import("@/lib/workspace/operations.server"),import("./duration"),import("@/lib/deliveries/deliveries.server"),import("./stock.server"),
    ]);
    const db=opsDB();
    const row=await db.from("stock_items").select("protected_delivery_id")
      .eq("id",data.id).eq("updated_at",data.version).is("business_id",null).maybeSingle();
    if(row.error || !row.data) throw new Error("La cuenta cambió. Actualiza Almacenamiento.");
    const result=await db.rpc("ma2_reactivate_stored_stock",{
      p_id:data.id,p_version:data.version,p_email:data.username,p_password:await encryptPayload({password:data.password}),
      p_provider:data.provider,p_months:data.months,p_day:data.day,p_expiry:expiresAfterMonths(data.day,data.months),
      p_panel_url:data.panelUrl,p_panel_user:data.panelUsername,
      p_panel_password:data.panelPassword ? await encryptPayload({password:data.panelPassword}) : "",
      p_receipt:data.receipt,p_cost:data.costCents,p_account:data.account || null,
      p_document:await stockRevocationPayload(row.data.protected_delivery_id,"Acceso anterior retirado antes de reactivar"),
    });
    if(result.error) throw new Error(result.error.message);
    return {ok:true as const};
  });
