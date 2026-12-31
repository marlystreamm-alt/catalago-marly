// Administrative corrections. Only called through authenticated server functions.
import { phoneNumber } from "./model";
import { readRecords, readRecord, opsDB } from "./operations.server";
import { decryptPayload, encryptPayload, getDeliveryRow } from "@/lib/deliveries/deliveries.server";
import type { ProtectedDeliveryPrivate } from "@/lib/deliveries/types";

const main = (r: {data: Record<string,string>}) => !r.data.shopId || r.data.shopId === "main";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function fail(message: string): never { throw new Error(message); }
async function rows(table: string, fields: string) {
  const result: any[] = [];
  for (let i=0;;i+=500) {
    const q=await opsDB().from(table).select(fields).is("business_id",null).order("id").range(i,i+499);
    if(q.error) fail("No se pudo verificar el inventario.");
    result.push(...(q.data||[]));
    if((q.data||[]).length<500) return result;
  }
}
export async function mergeMainClients(sourceId:string,targetId:string,sourceVersion:number,targetVersion:number) {
  if(sourceId===targetId) fail("Selecciona dos fichas distintas.");
  const all=await readRecords(), source=all.find(r=>r.id===sourceId),target=all.find(r=>r.id===targetId);
  if(!source||!target||source.module!=="clients"||target.module!=="clients"||!main(source)||!main(target)
    ||source.status!=="active"||target.status!=="active"||source.version!==sourceVersion||target.version!==targetVersion)
    throw new Error("Las fichas no están disponibles o cambiaron.");
  if(source.data.portalHash||target.data.portalHash||source.priceTier!==target.priceTier||source.creditMode!==target.creditMode)
    fail("Las fichas tienen condiciones de acceso o venta distintas.");
  const oldPhone=phoneNumber(source.data.whatsapp||""),newPhone=phoneNumber(target.data.whatsapp||"");
  if(!/^\d{11,15}$/.test(oldPhone)||!/^\d{11,15}$/.test(newPhone)||oldPhone===newPhone)
    fail("La unificación inicial requiere dos teléfonos distintos y válidos.");
  if(all.some(r=>r.module==="clients"&&r.id!==sourceId&&r.id!==targetId&&[oldPhone,newPhone].includes(phoneNumber(r.data.whatsapp||""))))
    fail("Otro contacto utiliza uno de los teléfonos.");
  const stock=await rows("stock_items","id,updated_at,client_whatsapp,client_name,related_order_id,protected_delivery_id"),
    released=await rows("ma2_released_stock_sales","id,client_whatsapp,related_order_id");
  const sourceStock=stock.filter(s=>phoneNumber(s.client_whatsapp||"")===oldPhone);
  const sourceReleased=released.filter(s=>phoneNumber(s.client_whatsapp||"")===oldPhone);
  const stockIds=new Set(sourceStock.map(s=>s.id));
  const relatedIds=new Set([...sourceStock,...sourceReleased].map(s=>s.related_order_id).filter(Boolean));
  for(const s of sourceStock) {
    const req=all.find(r=>r.id===s.related_order_id);
    if(req?.data.clientId&&req.data.clientId!==sourceId) fail("Un pedido tiene otro titular; requiere revisión.");
  }
  const patches=[];
  for(const r of all) {
    if(r.id===sourceId||r.id===targetId)continue;
    const byId=r.data.clientId===sourceId;
    const byPhone=phoneNumber(r.data.supportClientPhone||"")===oldPhone;
    const byStock=Boolean(r.supportStockId&&stockIds.has(r.supportStockId));
    const byOrder=relatedIds.has(r.id)&&r.module==="requests";
    const otherReference=Object.entries(r.data).some(([key,v])=>key!=="clientId"&&v===sourceId);
    if(otherReference) fail("Se encontró una referencia adicional al cliente; requiere revisión.");
    if(!byId&&!byPhone&&!byStock&&!byOrder) continue;
    if(!main(r)||(r.data.clientId&&r.data.clientId!==sourceId))fail("Se encontró una referencia de otro cliente o tienda.");
    const data={...r.data};
    if(byId||byOrder) data.clientId=targetId;
    if(data.clientReference===source.clientReference||byOrder) data.clientReference=target.clientReference||"";
    if(byPhone||byStock) {data.supportClientPhone=target.data.whatsapp;data.clientName=target.title;}
    if(phoneNumber(data.whatsapp||"")===oldPhone)data.whatsapp=target.data.whatsapp;
    if(data.clientName===source.title)data.clientName=target.title;
    patches.push({id:r.id,version:r.version,detail:await encryptPayload(data)});
  }
  const docIds=new Set([...sourceStock.map(s=>s.protected_delivery_id),...relatedIds].filter(id=>typeof id==="string"&&uuid.test(id)));
  // Preserve document tokens and histories. Never send or display credentials here.
  const docs=[];
  for(const id of docIds) {
    const row=await getDeliveryRow(String(id));
    if(!row) {
      if(sourceStock.some(s=>s.protected_delivery_id===id))fail("No se encontró un documento de entrega.");
      continue;
    }
    if(row.delivery_business_id)fail("Documento de otra tienda.");
    const old=String(row.detail);
    const p=await decryptPayload<ProtectedDeliveryPrivate>(old);
    if(phoneNumber(p.whatsapp||"")!==oldPhone)fail("El documento tiene un teléfono distinto.");
    if(stock.some(s=>s.protected_delivery_id===id&&!stockIds.has(s.id)))fail("Documento compartido con otro titular.");
    const detail=await encryptPayload({...p,client:target.title,whatsapp:target.data.whatsapp});
    docs.push({id,old,detail});
  }
  const result=await opsDB().rpc("ma2_merge_main_clients",{
    p_source:sourceId,p_target:targetId,p_source_version:sourceVersion,p_target_version:targetVersion,
    p_old_phone:oldPhone,p_new_phone:newPhone,p_new_whatsapp:target.data.whatsapp,p_new_name:target.title,
    p_ops_snapshot:all.map(r=>({id:r.id,version:r.version})),p_patches:patches,
    p_stock_snapshot:sourceStock.map(s=>({id:s.id,updated_at:s.updated_at})),
    p_released_ids:sourceReleased.map(s=>s.id),p_docs:docs
  });
  if(result.error)fail(result.error.message);
  return {ok:true as const};
}

export async function reverseMainDelivery(id:string,version:string) {
  const result=await opsDB().from("stock_items").select("id,updated_at,related_order_id,protected_delivery_id").eq("id",id).is("business_id",null).maybeSingle();
  if(result.error||!result.data||result.data.updated_at!==version)fail("La cuenta cambió.");
  const s=result.data;
  if(!uuid.test(s.related_order_id||"")||s.protected_delivery_id!==s.related_order_id)fail("Solo se puede revertir una entrega manual individual vinculada.");
  const request=await readRecord(s.related_order_id);
  if(request.module!=="requests"||!main(request)||request.status!=="completed"||request.data.manualStockId!==id||request.data.comboStockIds||request.data.deliveryReverted)
    fail("La entrega no es manual individual o ya se revirtió.");
  const row=await getDeliveryRow(s.protected_delivery_id);
  if(!row||row.delivery_business_id)fail("Documento no disponible en la tienda principal.");
  const old=String(row.detail),p=await decryptPayload<ProtectedDeliveryPrivate>(old);
  // The administrator confirms that access has already been recovered outside MA².
  const now=new Date().toISOString();
  const document=await encryptPayload({...p,status:"revoked",updatedAt:now,history:[...p.history,{at:now,kind:"revoked",detail:"Entrega revertida por administración"}].slice(-100)});
  const payload=await encryptPayload({...request.data,deliveryUrl:"",deliveryReverted:"true"});
  const rpc=await opsDB().rpc("ma2_reverse_main_delivery",{
    p_id:id,p_version:version,p_request:request.id,p_request_version:request.version,
    p_old_document:old,p_document:document,p_payload:payload
  });
  if(rpc.error)fail(rpc.error.message);
  return {ok:true as const};
}
