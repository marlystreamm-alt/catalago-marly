import { opsDB } from "@/lib/workspace/operations.server";
import type { OpsRecord } from "@/lib/workspace/model";
import { ownReceiptIds, projectOwnDeliveries, type DeliveryRow } from "./own-history";

export async function allPages<T>(query:(offset:number)=>PromiseLike<{data:T[]|null;error:unknown}>):Promise<T[]>{
 const out:T[]=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await query(offset);
  if(error)throw Error("No se pudo cargar todo el historial. Intenta nuevamente.");
  out.push(...(data||[]));if(!data||data.length<500)return out;
 }
}
export async function ownHistoricalServices(clientId:string,shopId:string|null,records:OpsRecord[],represented:Set<string>,purchaseIds:string[]){
 const ids=ownReceiptIds(records,clientId,shopId),db=opsDB(),active:DeliveryRow[]=[],released:DeliveryRow[]=[];
 const keys=[...ids].filter(id=>!represented.has(id));
 const scope=(q:any)=>shopId?q.eq("business_id",shopId):q.is("business_id",null);
 const columns="id,business_id,related_order_id,platform,account_type,delivered_on,expires_on,sale_price";
 for(let at=0;at<keys.length;at+=100){
  const batch=keys.slice(at,at+100);
  const [a,b]=await Promise.all([
   allPages<DeliveryRow>(offset=>scope(db.from("stock_items").select(columns+",renewal_status")).in("related_order_id",batch).order("id").range(offset,offset+499)),
   allPages<DeliveryRow>(offset=>scope(db.from("ma2_released_stock_sales").select(columns+",stock_id")).in("related_order_id",batch).order("id").range(offset,offset+499))
  ]);active.push(...a);released.push(...b);
 }
 const replacements:{purchase_id:string;report_id:string;created_at:string}[]=[];
 // The relation is granted by a previously scoped purchase, not by a caller-supplied ID.
 for(let at=0;at<purchaseIds.length;at+=100)replacements.push(...await allPages<{purchase_id:string;report_id:string;created_at:string}>(offset=>db.from("ma2_report_replacements")
   .select("purchase_id,report_id,created_at").in("purchase_id",purchaseIds.slice(at,at+100)).order("report_id").range(offset,offset+499)));
 return {priorDeliveries:projectOwnDeliveries(active,released,ids,represented,shopId),replacements};
}
