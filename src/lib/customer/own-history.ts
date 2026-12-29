import type { OpsRecord } from "../workspace/model.ts";

export type DeliveryRow = {
 id:string; business_id:string|null; related_order_id:string|null; platform:string; account_type:string;
 delivered_on:string|null; expires_on:string|null; sale_price:number|null; renewal_status?:string; stock_id?:string;
};
export type PriorDelivery = {id:string;orderId:string;title:string;deliveredOn:string;expiresOn:string|null;amount:number|null;status:string};

// Only immutable, explicit links to this authenticated contact may grant visibility.
// Never infer ownership by telephone, customer name, or reused stock_item ID.
export function ownReceiptIds(records:OpsRecord[],clientId:string,shopId:string|null) {
 return new Set(records.filter(r=>r.module==="requests"&&r.status==="completed"&&r.data.clientId===clientId
   &&(shopId?r.data.shopId===shopId:!r.data.shopId||r.data.shopId==="main")).map(r=>r.id));
}
export function projectOwnDeliveries(rows:DeliveryRow[],released:DeliveryRow[],receiptIds:Set<string>,represented:Set<string>,shopId:string|null) {
 const output=new Map<string,PriorDelivery>();
 for(const [archived,list] of [[true,released],[false,rows]] as const){
  for(const row of list){
   const orderId=row.related_order_id;
   if(row.business_id!==shopId||!orderId||!receiptIds.has(orderId)||represented.has(orderId)||!row.delivered_on)continue;
   const key=orderId+":"+(row.stock_id||row.id)+":"+row.delivered_on;
   if(output.has(key))continue;
   output.set(key,{id:row.id,orderId,title:[row.platform,row.account_type].filter(Boolean).join(" · "),deliveredOn:row.delivered_on,
    expiresOn:row.expires_on,amount:row.sale_price==null?null:Number(row.sale_price),
    status:archived?"Entrega anterior":row.renewal_status==="Sin suscripción"?"Sin suscripción":"Entregada"});
  }
 }
 return [...output.values()].sort((a,b)=>b.deliveredOn.localeCompare(a.deliveredOn)||a.id.localeCompare(b.id));
}
