import {phoneNumber,type OpsRecord} from "../workspace/model.ts";
import {deliveryDateKey} from "../stock/delivery-sort.ts";

export type ClientOrigin = "web"|"cyberdoc"|"manual";
export const ORIGIN_LABELS={web:"🌎 Tienda web",cyberdoc:"🔗 Cyberdoc",manual:"🌻 Manual"} as const;
export type ClientHistoryRow={id:string;title:string;date:string;kind:string;detail:string;amount?:number;expires?:string|null};
export type HistoryData={accounts:any[];purchases:any[];stock:any[];released:any[];orders:any[];replacements:any[]};
export function buildClientHistories(records:OpsRecord[],data:HistoryData){
 const contacts=records.filter(r=>r.module==="clients"&&(!r.data.shopId||r.data.shopId==="main"));
 const phone=(value:string)=>{const n=phoneNumber(value||"");return /^\d{11,15}$/.test(n)?n:"";};
 const normalizeName=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLowerCase();
 const isPlaceholder=(value:string,phoneValue:string)=>!value||/^(cliente|cliente cyberdoc|cyberdoc)$/.test(value)||value===phoneValue;
 const accountIds=new Set(data.accounts.map(a=>a.client_id));
 const byIdentity=new Map<string,string[]>(), byPhone=new Map<string,string[]>();
 for(const c of contacts){
  const p=phone(c.data.whatsapp), name=normalizeName(c.title);
  const identity=isPlaceholder(name,p)?(p?"phone:"+p:"id:"+c.id):"name:"+name;
  byIdentity.set(identity,[...(byIdentity.get(identity)||[]),c.id]);
  if(p)byPhone.set(p,[...(byPhone.get(p)||[]),c.id]);
 }
 const canonicalById=new Map(contacts.map(c=>[c.id,c.id]));
 for(const ids of byIdentity.values()){
  const ordered=[...ids].sort((a,b)=>Number(accountIds.has(b))-Number(accountIds.has(a))||
   (contacts.find(c=>c.id===a)?.createdAt||"").localeCompare(contacts.find(c=>c.id===b)?.createdAt||""));
  for(const id of ids)canonicalById.set(id,ordered[0]);
 }
 const resolve=(id:string|undefined)=>id?canonicalById.get(id)||id:undefined;
 const histories=new Map(contacts.filter(c=>resolve(c.id)===c.id).map(c=>[c.id,{origins:new Set<ClientOrigin>(),rows:[] as ClientHistoryRow[],accounts:[] as any[]}]));
 for(const c of contacts)if(/cyberdoc/i.test(c.data.notes||""))histories.get(resolve(c.id)!)?.origins.add("cyberdoc");
 const clientByName=new Map<string,string>();
 for(const c of contacts){const name=normalizeName(c.title);if(name&&!isPlaceholder(name,phone(c.data.whatsapp)))clientByName.set(name,resolve(c.id)!);}
 const contactId=(value:string,name="")=>{
  const named=name?clientByName.get(normalizeName(name)):undefined;
  if(named)return named;
  const ids=byPhone.get(phone(value))||[];
  return ids.length?resolve(ids[0]):undefined;
 };
 const add=(id:string|undefined,row:ClientHistoryRow,origin?:ClientOrigin)=>{const h=id?histories.get(resolve(id)!):undefined;if(!h)return;if(origin)h.origins.add(origin);if(!h.rows.some(r=>r.id===row.id))h.rows.push(row);};
 const purchaseById=new Map(data.purchases.map(p=>[p.id,p]));
 const orderById=new Map(data.orders.map(o=>[o.id,o]));
 for(const a of data.accounts){const h=histories.get(resolve(a.client_id)!);if(h){h.origins.add("web");h.accounts.push(a);}}
 for(const p of data.purchases)add(p.client_id,{id:"purchase:"+p.id,title:p.title,date:p.created_at,kind:"Compra web",detail:"Entregada",amount:Number(p.amount_cents)/100,expires:p.expires_on},"web");
 const requestById=new Map(records.filter(r=>r.module==="requests").map(r=>[r.id,r]));
 for(const o of data.orders){
  const linked=data.stock.find(s=>s.related_order_id===o.id), name=String(o.client_name||o.clientName||"");
  const id=resolve(requestById.get(o.notification_order_id)?.data.clientId)||contactId(o.whatsapp,name)||(!o.whatsapp?contactId(linked?.client_whatsapp,name):undefined);
  const origin=o.source_key==="web_catalog"?"web":"cyberdoc";
  const state=o.status==="completed"?"Entregado":o.status==="in_process"&&o.stock_item_id?"Asignada · pendiente de entrega":o.status==="in_process"?"En proceso":o.status==="cancelled"?"Cancelado":o.status==="rejected"?"Rechazado":"Pendiente";
  const number=phone(o.whatsapp||"");
  add(id,{id:"order:"+o.id,title:o.service_name,date:o.finalized_at||o.delivered_on||o.assigned_at||o.created_at,kind:origin==="web"?"Pedido web":"Pedido Cyberdoc",detail:number?state+" · WhatsApp +"+number:state,expires:o.expires_on},origin);
 }
 const linkedRequests=new Set<string>();
 for(const s of data.stock){
  if(purchaseById.has(s.related_order_id)||orderById.has(s.related_order_id))continue;
  const name=String(s.client_name||"");
  const id=resolve(requestById.get(s.related_order_id)?.data.clientId)||contactId(s.client_whatsapp,name);
  if(!id)continue;
  if(s.related_order_id)linkedRequests.add(s.related_order_id);
  const number=phone(s.client_whatsapp||"");
  add(id,{id:"stock:"+s.id+":"+s.delivered_on,title:s.platform+" · "+(s.account_type||"Cuenta"),date:s.delivered_on,kind:"Cuenta entregada",detail:number?s.status+" · WhatsApp +"+number:s.status,amount:Number(s.sale_price),expires:s.expires_on});
 }
 for(const s of data.released){
  const id=contactId(s.client_whatsapp,String(s.client_name||""));
  if(!id)continue;
  if(data.purchases.some(p=>p.client_id===id&&p.stock_id===s.stock_id&&deliveryDateKey(p.created_at).startsWith(s.delivered_on))||data.orders.some(o=>o.stock_item_id===s.stock_id&&contactId(o.whatsapp,String(o.client_name||""))===id&&deliveryDateKey(o.delivered_on||o.finalized_at).startsWith(s.delivered_on)))continue;
  const number=phone(s.client_whatsapp||"");
  add(id,{id:"released:"+s.id,title:s.platform+" · "+(s.account_type||"Cuenta"),date:s.delivered_on,kind:"Cuenta anterior",detail:number?"Historial de entrega · WhatsApp +"+number:"Historial de entrega",amount:Number(s.sale_price),expires:s.expires_on});
 }
 for(const r of records){
  if(!["requests","reports","questions"].includes(r.module)||!r.data.clientId)continue;
  if(r.module==="requests"&&(linkedRequests.has(r.id)||data.orders.some(o=>o.notification_order_id===r.id)))continue;
  add(r.data.clientId,{id:"record:"+r.id,title:r.title,date:r.updatedAt||r.createdAt,kind:r.module==="reports"?"Reporte":r.module==="questions"?"Consulta":r.data.comboStockIds?"Combo":"Solicitud / entrega",detail:r.module==="reports"&&r.data.reply?r.status+" · "+r.data.reply:r.status,amount:r.module==="requests"&&r.data.amount?Number(r.data.amount):undefined});
 }
 for(const r of data.replacements){const p=purchaseById.get(r.purchase_id);if(p)add(p.client_id,{id:"replacement:"+r.report_id,title:p.title,date:r.created_at,kind:"Reposición",detail:"Cambio de cuenta sin cobro",expires:p.expires_on});}
 for(const h of histories.values()){if(!h.origins.size)h.origins.add("manual");h.rows.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));}
 return histories;
}

/** Informational only: never changes access, tariff, wallet or assignment permissions. */
export function recentClientAssignment(createdAt:string,rows:ClientHistoryRow[],today:string){
 const assignments=rows.filter(r=>["Compra web","Cuenta entregada","Cuenta anterior","Reposición"].includes(r.kind)||(["Pedido web","Pedido Cyberdoc","Solicitud / entrega","Combo"].includes(r.kind)&&["Entregado","completed","Asignada · pendiente de entrega"].includes(r.detail)));
 const last=[deliveryDateKey(createdAt),...assignments.map(r=>deliveryDateKey(r.date))].filter(d=>!d.startsWith("9999")).sort().at(-1)?.slice(0,10);
 if(!last)return true;
 const [y,m,d]=today.split("-").map(Number),previous=new Date(Date.UTC(y,m-2,1));
 const days=new Date(Date.UTC(previous.getUTCFullYear(),previous.getUTCMonth()+1,0)).getUTCDate();
 const cutoff=new Date(Date.UTC(previous.getUTCFullYear(),previous.getUTCMonth(),Math.min(d,days))).toISOString().slice(0,10);
 return last>=cutoff;
}
