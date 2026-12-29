import { createHash } from "node:crypto";
import { expiresAfterMonths, businessToday, newStockPurchaseDates } from './duration';
import type { StockItem, StockStatus, PackageAccess } from "./types";
import type { ProtectedDeliveryPrivate } from "@/lib/deliveries/types";
type Row = Record<string, unknown>;
async function admin(){ const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); return supabaseAdmin; }
const s=(v:unknown)=>typeof v === "string" ? v : "";
export async function rowToStock(row: Row): Promise<StockItem>{
  let password="";
  let packageAccesses: PackageAccess[] | undefined;
  const cipher=s(row["password_cipher"]);
  if(cipher){ try { const d=await import("@/lib/deliveries/deliveries.server"); const decoded=await d.decryptPayload<{password:string;packageAccesses?:PackageAccess[]}>(cipher); password=decoded.password ?? ""; packageAccesses=Array.isArray(decoded.packageAccesses)?decoded.packageAccesses:undefined; } catch { password=""; } }
  let panelPassword="";
  const panelCipher=s(row["panel_password_cipher"]);
  if(panelCipher){ try { const d=await import("@/lib/deliveries/deliveries.server"); panelPassword=(await d.decryptPayload<{password:string}>(panelCipher)).password ?? ""; } catch { panelPassword=""; } }
  return { packageAccesses, supportCaseId:s(row["support_case_id"]), durationMonths:Number(row["duration_months"]||1), startsOnSale:row["starts_on_sale"]!==false, id:s(row["id"]), businessId: row["business_id"] ? s(row["business_id"]) : null, platform:s(row["platform"]), accountType:s(row["account_type"]), stockKind:(s(row["stock_kind"]) === "profile" ? "profile" : "complete"), parentStockId:row["parent_stock_id"]?s(row["parent_stock_id"]):null, username:s(row["username"]), password, profilePin:s(row["profile_pin"]), profileName:s(row["profile_name"]), providerExpiresOn:row["provider_expires_on"]?s(row["provider_expires_on"]):null, panelUrl:s(row["panel_url"]), panelUsername:s(row["panel_username"]), panelPassword, provider:s(row["provider"]), catalogRef:s(row["catalog_ref"]), clientName:s(row["client_name"]), clientWhatsapp:s(row["client_whatsapp"]), status:s(row["status"]) as StockStatus, acquiredOn:row["acquired_on"]?s(row["acquired_on"]):null, deliveredOn:row["delivered_on"]?s(row["delivered_on"]):null, expiresOn:row["expires_on"]?s(row["expires_on"]):null, notes:s(row["notes"]), cost:row["cost"] == null ? null : Number(row["cost"]), salePrice:Number(row["sale_price"]??0)||0, relatedOrderId:s(row["related_order_id"]), renewalStatus:s(row["renewal_status"]), renewalNotifiedAt:row["renewal_notified_at"]?s(row["renewal_notified_at"]):null, protectedDeliveryId:s(row["protected_delivery_id"]), createdAt:s(row["created_at"]), updatedAt:s(row["updated_at"]) };
}
export async function listStock(businessId: string | null){
 const db=await admin(); const out:StockItem[]=[]; for(let from=0;;from+=1000){let q=db.from("stock_items").select("*").order("created_at",{ascending:false}).order("id"); q=businessId ? q.eq("business_id",businessId) : q.is("business_id",null); const {data,error}=await q.range(from,from+999); if(error) throw new Error(error.message); for(const r of data??[]) out.push(await rowToStock(r as Row)); if((data?.length||0)<1000)break;} return out;
}
async function stockPayload(item: Omit<StockItem,"createdAt"|"updatedAt">){
 if (!item.id) {
   const acquiredOn = item.acquiredOn || businessToday();
   item = item.parentStockId
     ? { ...item, acquiredOn }
     : { ...item, ...newStockPurchaseDates(acquiredOn, item.providerExpiresOn, item.durationMonths || 1) };
 }
 const d=await import("@/lib/deliveries/deliveries.server"); const payload={ duration_months:item.durationMonths||1, starts_on_sale:item.startsOnSale!==false, business_id:item.businessId, platform:item.platform, account_type:item.accountType, stock_kind:item.stockKind||"complete", parent_stock_id:item.parentStockId||null, username:item.username, password_cipher: item.password ? await d.encryptPayload({password:item.password,...(item.packageAccesses?.length?{packageAccesses:item.packageAccesses}:{})}) : "", profile_pin:item.profilePin, ...(item.profileName!==undefined?{profile_name:item.profileName.trim()||null}:{}), ...(item.providerExpiresOn!==undefined?{provider_expires_on:item.providerExpiresOn}:{}), panel_url:item.panelUrl, panel_username:item.panelUsername, panel_password_cipher: item.panelPassword ? await d.encryptPayload({password:item.panelPassword}) : "", provider:item.provider, catalog_ref:item.catalogRef, client_name:item.clientName, client_whatsapp:item.clientWhatsapp, status:item.status, acquired_on:item.acquiredOn||null, delivered_on:item.deliveredOn||null, expires_on:item.expiresOn||(item.startsOnSale===false?expiresAfterMonths(item.acquiredOn||businessToday(),item.durationMonths||1):null), notes:item.notes, cost:item.cost, sale_price:item.salePrice||0, related_order_id:item.relatedOrderId||"", renewal_status:item.renewalStatus||"", renewal_notified_at:item.renewalNotifiedAt||null, protected_delivery_id:item.protectedDeliveryId||null, updated_at:new Date().toISOString() };
 const { registeredKeys }=await import("./registration");
 return {...payload,package_access_hashes:item.packageAccesses?.length ? registeredKeys(item).map(key=>createHash("sha256").update(key.replaceAll("\u0000","\u001f")).digest("hex")) : []};
}
export async function saveStock(item: Omit<StockItem,"createdAt"|"updatedAt">){
 const db=await admin(); const payload=await stockPayload(item);
 const {platform,username,password_cipher,panel_url,panel_username,panel_password_cipher,provider,provider_expires_on,acquired_on,...profilePayload}=payload;
 // Shared credentials are owned by the parent; editing a linked profile cannot overwrite them.
 const {password_cipher: _packageCipher,package_access_hashes: _packageKeys,...packageMetadata}=payload;
 const updatePayload=item.id&&item.packageAccesses?.length ? packageMetadata : item.id&&item.parentStockId?profilePayload:payload;
 const q=item.id ? (item.businessId ? db.from("stock_items").update(updatePayload).eq("id",item.id).eq("business_id",item.businessId) : db.from("stock_items").update(updatePayload).eq("id",item.id).is("business_id",null)).select("*").single() : db.from("stock_items").insert(payload).select("*").single(); const {data,error}=await q; if(error) throw new Error(error.message); return rowToStock(data as Row);
}
/** Atomic bulk insert: either every reviewed row is inserted or none is. */
export async function insertStockBatch(items: Omit<StockItem,"createdAt"|"updatedAt">[]) {
 const db=await admin();
 const rows=await Promise.all(items.map(stockPayload));
 const {data,error}=await db.from("stock_items").insert(rows).select("*");
 if(error)throw new Error("No se guardó el lote: revisa duplicados y datos.");
 return Promise.all((data??[]).map(row=>rowToStock(row as Row)));
}
export async function removeStock(id:string,businessId:string|null){ const db=await admin(); let q=db.from("stock_items").delete().eq("id",id); q=businessId?q.eq("business_id",businessId):q.is("business_id",null); const {data,error}=await q.select("id"); if(error) throw new Error(error.message); if(!data?.length) throw new Error("No se encontró el registro de stock para eliminar"); }

/** Renew the current assignment and its linked delivery in one transaction. */
export async function confirmStockRenewal(id: string, businessId: string | null, version: string, expiresOn: string) {
  const { opsDB } = await import("@/lib/workspace/operations.server");
  const { error } = await opsDB().rpc("ma2_confirm_stock_renewal", {
    p_id: id, p_business: businessId, p_version: version, p_expiry: expiresOn,
  });
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

export async function updateMainRenewal(id: string, version: string, expiresOn?: string, moveId?: string) {
  if (moveId) {
    if (!expiresOn) throw new Error("Indica la nueva vigencia para vincular el pago.");
    const { opsDB } = await import("@/lib/workspace/operations.server");
    const { error } = await opsDB().rpc("ma2_renew_stock_with_payment", {
      p_id: id, p_version: version, p_expiry: expiresOn, p_move: moveId,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  }
  if (expiresOn !== undefined) return confirmStockRenewal(id, null, version, expiresOn);
  const db = await admin();
  const now = new Date().toISOString();
  const result = await db.from("stock_items").update({ renewal_notified_at: now, updated_at: now })
    .eq("id", id).eq("updated_at", version).is("business_id", null)
    .in("status", ["assigned","expiring","expired","review"]).select("id").maybeSingle();
  if (result.error || !result.data) throw new Error("El servicio cambió. Actualiza la lista e inténtalo de nuevo.");
  await logStockHistory(id, null, "avisado", "Recordatorio marcado como enviado");
  return { ok: true as const };
}

export async function correctDeliveryExpiry(id: string, version: string, expiresOn: string) {
  const date = new Date(`${expiresOn}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== expiresOn)
    throw new Error("Elige una fecha válida.");
  const db = await admin();
  const result = await db.from("stock_items")
    .update({ expires_on: expiresOn, updated_at: new Date().toISOString() })
    .eq("id", id).eq("updated_at", version).is("business_id", null)
    .neq("status", "available").not("delivered_on", "is", null)
    .select("id").maybeSingle();
  if (result.error || !result.data) throw new Error("La entrega cambió o ya no está asignada. Actualiza la lista.");
  await logStockHistory(id, null, "editado", `Vigencia corregida: ${expiresOn}`);
  return { ok: true as const };
}

/** Return an unsold expired unit to inventory after the administrator verifies access. */
export async function reactivateUnsoldStock(id:string,version:string,expiresOn:string){
  const db=await admin();
  const today=businessToday();
  const date=new Date(expiresOn+"T12:00:00Z");
  if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==expiresOn||expiresOn<=today) throw new Error("Indica una vigencia futura");
  const row=await db.from("stock_items").select("id,status,account_type,client_name,delivered_on,related_order_id,protected_delivery_id,expires_on,updated_at").eq("id",id).is("business_id",null).maybeSingle();
  if(row.error||!row.data||row.data.updated_at!==version||!["available","expired"].includes(row.data.status)||row.data.account_type==="split_parent"||row.data.client_name||row.data.delivered_on||row.data.related_order_id||row.data.protected_delivery_id||!(row.data.status==="expired"||row.data.expires_on&&row.data.expires_on<=today))
    throw new Error("La cuenta cambió o tiene una entrega vinculada. Revisa el inventario.");
  const children=await db.from("stock_items").select("id").eq("parent_stock_id",id).limit(1);
  if(children.error||children.data?.length)throw new Error("Esta cuenta contiene perfiles. Revisa sus vigencias individuales.");
  const result=await db.from("stock_items").update({status:"available",expires_on:expiresOn,updated_at:new Date().toISOString(),renewal_status:"Acceso verificado",renewal_notified_at:null}).eq("id",id).eq("updated_at",version).is("business_id",null).select("id").maybeSingle();
  if(result.error||!result.data)throw new Error("La cuenta cambió. Actualiza e inténtalo de nuevo.");
  await logStockHistory(id,null,"reactivado",`Acceso verificado · vence ${expiresOn}`);
  return {ok:true};
}

export async function logStockHistory(stockId:string,businessId:string|null,action:string,detail:string){
 const db=await admin(); const {error}=await db.from("stock_history").insert({stock_id:stockId,business_id:businessId,action,detail}); if(error) throw new Error(error.message);
}

export async function stockRevocationPayload(documentId: string | null, reason: string) {
  if (!documentId) return null;
  const deliveries = await import("@/lib/deliveries/deliveries.server");
  const row = await deliveries.getDeliveryRow(documentId);
  if (!row) return null;
  const payload = await deliveries.decryptPayload<ProtectedDeliveryPrivate>(String(row.detail));
  const now = new Date().toISOString();
  return deliveries.encryptPayload({ ...payload, status: "revoked", updatedAt: now,
    history: [...payload.history, { at: now, kind: "revoked", detail: reason }].slice(-100) });
}

export async function reviewStock(id: string, businessId: string | null, version: string, action: "nonrenewal" | "release" | "expire" | "verified_release" | "verified_invalid" | "early_cancel", expiresOn?: string, reason?: string, verifyRenewedUnit = false) {
  const db = await admin();
  let query = db.from("stock_items").select("id,updated_at,protected_delivery_id,status,expires_on").eq("id", id);
  query = businessId ? query.eq("business_id", businessId) : query.is("business_id", null);
  const { data, error } = await query.maybeSingle();
  if (error || !data || data.updated_at !== version) throw new Error("La cuenta cambió. Actualiza el inventario.");
  const closing = action !== "nonrenewal" || data.status === "expired" || Boolean(data.expires_on && data.expires_on < businessToday());
  const document = closing ? await stockRevocationPayload(data.protected_delivery_id, "Cuenta sin renovación") : null;
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const dbRpc = opsDB();
  const result = verifyRenewedUnit
    ? await dbRpc.rpc("ma2_release_stock_unit", { p_id: id, p_business: businessId, p_version: version, p_expiry: expiresOn || null, p_document: document })
    : await dbRpc.rpc("ma2_review_stock", { p_id: id, p_business: businessId, p_version: version, p_action: action, p_expiry: expiresOn || null, p_document: document, p_reason: reason?.trim() || null });
  if (result.error) throw new Error(result.error.message);
  return { status: String(result.data) };
}

/** Validate a single sellable unit without changing sibling profiles. */
export async function verifyStockUnit(id:string,version:string,active:boolean,expiry?:string,businessId:string|null=null, accessRecovered=false){
  const db=await admin();
  const query=db.from("stock_items").select("id,status,expires_on,account_type,updated_at,stock_kind,platform,protected_delivery_id").eq("id",id);
  const {data,error}=await (businessId ? query.eq("business_id",businessId) : query.is("business_id",null)).maybeSingle();
  if(error||!data||data.updated_at!==version||data.account_type==="split_parent")throw new Error("La cuenta cambió o es un contenedor de perfiles.");
  const children=await db.from("stock_items").select("id").eq("parent_stock_id",id).limit(1);
  if(children.error||children.data?.length)throw new Error("Valida los perfiles individualmente.");
  if(active&&!["expired","review"].includes(data.status)&&!(data.expires_on&&data.expires_on<businessToday()))throw new Error("La cuenta todavía está vigente; no se puede liberar.");
  if (active && !businessId && data.stock_kind === "profile" && /^paramount/i.test(data.platform.trim())) {
    const document = accessRecovered
      ? await stockRevocationPayload(data.protected_delivery_id, "Acceso de Paramount recuperado")
      : null;
    const { opsDB } = await import("@/lib/workspace/operations.server");
    const result = await opsDB().rpc("ma2_release_paramount_profile", {
      p_id: id, p_version: version, p_expiry: expiry ?? null, p_document: document, p_access_recovered: accessRecovered,
    });
    if (result.error) throw new Error(result.error.message);
    return { status: String(result.data) };
  }
  return reviewStock(id,businessId,version,active?"verified_release":"verified_invalid",expiry,undefined,active);
}

export async function expireStockReviews() {
  const db = await admin();
  const {data,error}=await db.from("stock_items").select("id,business_id,updated_at").eq("status","review").or("renewal_status.is.null,renewal_status.neq.Pendiente de recuperación").lt("expires_on",businessToday()).limit(100);
  if(error)throw new Error(error.message);
  for(const item of data||[]){
    try{await reviewStock(item.id,item.business_id,item.updated_at,"expire");}
    catch(error){console.error("No se pudo concluir revisión de stock",item.id,error);}
  }
}
export async function listStockHistory(stockId:string,businessId:string|null){
 const db=await admin(); let q=db.from("stock_history").select("*").eq("stock_id",stockId).order("created_at",{ascending:false}).limit(100);
 q=businessId?q.eq("business_id",businessId):q.is("business_id",null); const {data,error}=await q; if(error) throw new Error(error.message);
 return (data??[]).map((r:any)=>({id:String(r.id),action:String(r.action??""),detail:String(r.detail??""),createdAt:String(r.created_at??"")}));
}

export async function convertStockProfiles(id:string,businessId:string|null,count:number){
 const db=await admin();
 let query=db.from("stock_items").select("account_type").eq("id",id);
 query=businessId?query.eq("business_id",businessId):query.is("business_id",null);
 const current=await query.maybeSingle();
 if(current.error||!current.data||current.data.account_type==="Paquete")throw new Error("El paquete no puede dividirse en perfiles.");
 const {data,error}=await db.rpc("ma2_stock_convert_profiles",{p_id:id,p_business:businessId,p_count:count});
 if(error)throw new Error(error.message);
 return {count:Number(data)};
}

export async function verifyStockFamily(root: string, members: {id:string;version:string}[], active: boolean, expiry?: string, reason?: string, earlyCancellation=false) {
  const db = await admin();
  const {data, error} = await db.from("stock_items").select("id,protected_delivery_id")
    .in("id", members.map(row => row.id)).is("business_id", null);
  if (error || data.length !== members.length) throw new Error("La lista de perfiles cambió. Actualiza la lista.");
  const ds = await import("@/lib/deliveries/deliveries.server");
  const documents = new Map<string,string>();
  for (const {protected_delivery_id:id} of data) {
    if (!id || documents.has(id)) continue;
    const row = await ds.getDeliveryRow(id);
    if (!row) continue;
    const payload = await ds.decryptPayload<ProtectedDeliveryPrivate>(String(row.detail));
    const now = new Date().toISOString();
    documents.set(id, await ds.encryptPayload({...payload,status:"revoked",updatedAt:now,
      history:[...payload.history,{at:now,kind:"revoked",detail:"Baja anticipada colectiva"}].slice(-100)}));
  }
  if (earlyCancellation && !reason?.trim()) throw new Error("Indica el motivo de la baja colectiva.");
  const {opsDB} = await import("@/lib/workspace/operations.server");
  const result = await opsDB().rpc("ma2_verify_stock_family", {
    p_root:root,
    p_members:members.map(row=>({...row,reason:earlyCancellation?reason?.trim():null,document:documents.get(data.find(item=>item.id===row.id)?.protected_delivery_id||"")})),
    p_action:active?"verified_release":earlyCancellation?"early_cancel_collective":"verified_invalid",
    p_expiry:expiry||null,
  });
  if (result.error) throw new Error(result.error.message);
  return {ok:true};
}

export async function markProviderSupport(id: string, version: string) {
 const db=await admin();
 const result=await db.from("stock_items").update({status:"provider_replacement",updated_at:new Date().toISOString()})
   .eq("id",id).eq("updated_at",version).is("business_id",null)
   .in("status",["assigned","expiring","expired"]).select("id").maybeSingle();
 if(result.error||!result.data)throw new Error("La cuenta cambió o ya está en soporte. Actualiza la lista.");
 await logStockHistory(id,null,"soporte proveedor","Registrado el "+businessToday());
 return {ok:true as const};
}
