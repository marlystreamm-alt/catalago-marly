import type {ClientHistoryRow} from "./client-history.ts";
import type {OpsRecord} from "../workspace/model.ts";
export type WalletRow={id:string;client_id:string;amount_cents:number;kind:string;created_at:string;request_id?:string};
export type ClientReportFilters={client:string;from:string;to:string;kind:string;dateField:"activity"|"expiry"};
export type ClientReportRow={clientId:string;client:string;id:string;title:string;kind:string;date:string;expiry:string;amount:number|null;balance:number;debt:number;status:string};
function day(value:string){
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const parsed=new Date(value);
 return Number.isNaN(parsed.getTime())?"":new Intl.DateTimeFormat("en-CA",{timeZone:"America/Monterrey",year:"numeric",month:"2-digit",day:"2-digit"}).format(parsed);
}
export function reportClients(contacts:OpsRecord[],histories:Map<string,{rows:ClientHistoryRow[]}>,wallet:WalletRow[],filters:ClientReportFilters){
 const clients=contacts.filter(r=>r.module==="clients"&&(!r.data.shopId||r.data.shopId==="main")&&(!filters.client||filters.client===r.id));
 const rows:ClientReportRow[]=[];
 const balances=new Map<string,{balance:number;debt:number}>();
 for(const c of clients){
  const movements=wallet.filter(w=>w.client_id===c.id);
  const balance=movements.filter(w=>!["credit","repayment"].includes(w.kind)).reduce((n,w)=>n+Number(w.amount_cents),0)/100;
  const debt=movements.filter(w=>["credit","repayment"].includes(w.kind)).reduce((n,w)=>n+Number(w.amount_cents),0)/100;
  balances.set(c.id,{balance,debt});
  const activity=[...(histories.get(c.id)?.rows||[])];
  // Wallet purchase debits are ledger movements, not additional sales.
  const all=activity.map(r=>({id:r.id,title:r.title,date:day(r.date),expiry:r.expires?day(r.expires):"",kind:r.kind,amount:typeof r.amount==="number"&&Number.isFinite(r.amount)?r.amount:null,status:r.inferred?"Vínculo por revisar":r.kind==="Reporte"?"Reporte registrado":r.kind==="Reposición"?"Sin cobro":"Registrado"}));
  for(const w of movements)all.push({id:"wallet:"+w.id,title:({purchase:"Débito por compra",recharge:"Recarga",payment:"Pago",credit:"Crédito",repayment:"Abono",refund:"Reembolso"} as Record<string,string>)[w.kind]||"Movimiento de saldo",date:day(w.created_at),expiry:"",kind:"Pago / saldo",amount:Number(w.amount_cents)/100,status:"Registrado"});
  if(!filters.from&&!filters.to&&(!filters.kind||filters.kind==="Saldo actual"))all.push({id:"balance:"+c.id,title:"Saldo actual / crédito pendiente",date:"",expiry:"",kind:"Saldo actual",amount:null,status:c.status==="active"?"Activo":"Inactivo"});
  for(const r of all){
   const d=filters.dateField==="expiry"?r.expiry:r.date;
   if(filters.kind&&r.kind!==filters.kind)continue;
   if((filters.from||filters.to||filters.dateField==="expiry")&&!d)continue;
   if(filters.from&&d<filters.from||filters.to&&d>filters.to)continue;
   rows.push({...r,clientId:c.id,client:c.title,balance,debt});
  }
 }
 return {rows:rows.sort((a,b)=>b.date.localeCompare(a.date)||a.client.localeCompare(b.client)||a.id.localeCompare(b.id)),balances};
}
export function reportCsv(rows:ClientReportRow[]){
 const quote=(v:unknown)=>{let s=String(v??"");if(/^\s*[=+@-]|^[\t\r\n]/.test(s)&&typeof v!=="number")s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 return "\ufeff"+[["Cliente","Referencia","Concepto","Tipo","Fecha","Vencimiento","Importe MXN","Saldo actual MXN","Crédito pendiente MXN","Estado"],
  ...rows.map(r=>[r.client,r.clientId,r.title,r.kind,r.date,r.expiry,r.amount,r.balance,r.debt,r.status])].map(row=>row.map(quote).join(",")).join("\r\n");
}
