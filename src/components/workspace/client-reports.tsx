import { useMemo,useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money,type OpsRecord } from "@/lib/workspace/model";
import type { ClientHistoryRow } from "@/lib/customer/client-history";
import { reportClients,reportCsv,type WalletRow,type ClientReportFilters } from "@/lib/customer/client-report";
const initial:ClientReportFilters={client:"",from:"",to:"",kind:"",dateField:"activity"};
const kinds=["Compra web","Pedido web","Pedido Cyberdoc","Cuenta entregada","Cuenta anterior","Solicitud / entrega","Combo","Reporte","Consulta","Reposición","Pago / saldo","Saldo actual"];
export function ClientReports({records,histories,entries}:{records:OpsRecord[];histories:Map<string,{rows:ClientHistoryRow[]}>;entries:WalletRow[]}){
 const [filters,setFilters]=useState(initial),[shown,setShown]=useState(100);
 const clients=records.filter(r=>r.module==="clients"&&(!r.data.shopId||r.data.shopId==="main")).sort((a,b)=>a.title.localeCompare(b.title));
 const {rows,balances}=useMemo(()=>reportClients(records,histories,entries,filters),[records,histories,entries,filters]);
 const change=(key:keyof ClientReportFilters,value:string)=>{setFilters(f=>({...f,[key]:value}));setShown(100);};
 const totals=[...balances.values()].reduce((a,b)=>({balance:a.balance+b.balance,debt:a.debt+b.debt}),{balance:0,debt:0});
 const invalid=Boolean(filters.from&&filters.to&&filters.from>filters.to);
 const download=()=>{const url=URL.createObjectURL(new Blob([reportCsv(rows)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="MA2-reporte-clientes.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <details className="seller-disclosure"><summary>Reportes de clientes · individual y consolidado</summary><div className="seller-disclosure-body space-y-3">
  <div className="grid gap-2 sm:grid-cols-2">
   <label className="seller-field">Cliente<select className="buyer-select" value={filters.client} onChange={e=>change("client",e.target.value)}><option value="">Todos los clientes de MA²</option>{clients.map(c=><option key={c.id} value={c.id}>{c.title} · {c.clientReference||c.id.slice(0,8)}</option>)}</select></label>
   <label className="seller-field">Tipo de actividad<select className="buyer-select" value={filters.kind} onChange={e=>change("kind",e.target.value)}><option value="">Todas</option>{kinds.map(k=><option key={k}>{k}</option>)}</select></label>
   <label className="seller-field">Filtrar por<select className="buyer-select" value={filters.dateField} onChange={e=>change("dateField",e.target.value)}><option value="activity">Fecha de actividad</option><option value="expiry">Vencimiento</option></select></label>
   <label className="seller-field">Desde<Input type="date" value={filters.from} onChange={e=>change("from",e.target.value)}/></label>
   <label className="seller-field">Hasta<Input type="date" value={filters.to} onChange={e=>change("to",e.target.value)}/></label>
  </div>
  <p className="text-sm">{balances.size} clientes · Saldo actual: <b>{money(totals.balance)}</b> · Crédito pendiente: <b>{money(totals.debt)}</b></p>
  <p className="text-xs text-muted-foreground">Los saldos son actuales, no del intervalo. Las compras y sus débitos se muestran por separado; no deben sumarse entre sí. Las coincidencias históricas de nombre o WhatsApp son orientativas, solo para revisión administrativa.</p>
  {invalid?<p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>:<><div className="flex flex-wrap gap-2"><Button size="sm" disabled={!rows.length} onClick={download}>Exportar CSV ({rows.length})</Button><Button size="sm" variant="outline" onClick={()=>{setFilters(initial);setShown(100);}}>Limpiar filtros</Button></div>
  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th>Cliente</th><th>Actividad</th><th>Fecha</th><th>Vence</th><th>Importe</th></tr></thead><tbody>{rows.slice(0,shown).map(r=><tr className="border-t" key={r.clientId+":"+r.id}><td className="p-2">{r.client}</td><td className="p-2">{r.title}<small className="block">{r.kind} · {r.status}</small></td><td>{r.date||"—"}</td><td>{r.expiry||"—"}</td><td>{r.amount===null?"—":money(r.amount)}</td></tr>)}</tbody></table></div>
  {!rows.length&&<p>Sin movimientos para estos filtros.</p>}{rows.length>shown&&<Button size="sm" variant="outline" onClick={()=>setShown(n=>n+100)}>Ver más</Button>}</>}
 </div></details>;
}
