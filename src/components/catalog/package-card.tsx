import {useState,type ReactNode} from "react";
import {Tv,Pencil,SlidersHorizontal,ChevronUp} from "lucide-react";
import "./package-card.css";
import {Button} from "@/components/ui/button";
import {PackageDeliverySummary,type PackageDeliverySummaryProps} from "@/components/workspace/package-delivery-summary";
import {StockPlatformMark} from "@/components/workspace/stock-platform-mark";
type Access={platform:string;username:string;providerExpiresOn?:string|null};
export type PackageProps={title:string;number:string;status:string;expiry?:string;accounts:Access[];assign?:()=>void;edit?:()=>void;details?:()=>void;busy?:boolean;children?:ReactNode;stockMode?:boolean;delivery?:PackageDeliverySummaryProps};
export function PackageCard({title,number,status,expiry,accounts,assign,edit,details,busy,children,stockMode,delivery}:PackageProps){
 const [open,toggle]=useState(true);
 if(delivery)return <><details className="seller-disclosure delivery-reference-card" data-package-delivery="package">
  <PackageDeliverySummary title={title} {...delivery}/>
  <div className="seller-disclosure-body delivery-reference-body">
    <div className="delivery-reference-tools">
      {edit&&<Button size="sm" variant="outline" disabled={busy} onClick={edit}><Pencil/>Editar</Button>}
      {details&&<Button size="sm" variant="outline" disabled={busy} onClick={details}><SlidersHorizontal/>Detalles y acciones</Button>}
    </div>
  </div>
 </details>{children}</>;
 if(stockMode){
  const providerDates=accounts.map(a=>a.providerExpiresOn).filter((date):date is string=>Boolean(date)).sort();
  return <><details className="seller-disclosure !rounded-none !border-x-0 !border-t-0 last:!border-b-0" aria-label={title+" #"+number}>
    <summary><StockPlatformMark name={title} kind="complete" months={12}/><span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold">{title}</span>
      <span className="flex flex-wrap items-center gap-1 text-xs font-medium text-muted-foreground"><span className="inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-violet-800 dark:bg-violet-950 dark:text-violet-200">Completa</span><span>#{number}</span></span>
      <span className="block text-xs text-muted-foreground">Vencimiento del cliente · {expiry||"Se calcula al entregar"}</span>
      {providerDates[0]&&<span className="block text-xs text-muted-foreground">Proveedor: {providerDates[0]}</span>}
    </span><span className="flex shrink-0 items-center gap-1.5 text-xs"><span className={`size-2 shrink-0 rounded-full ${status==="Disponible"?"bg-emerald-500":status==="Asignada"?"bg-sky-500":"bg-amber-500"}`}/>{status}</span></summary>
    <div className="seller-disclosure-body flex flex-wrap gap-2">
      {assign&&<Button size="sm" disabled={busy} onClick={assign}>Asignar</Button>}
      {edit&&<Button size="sm" variant="outline" disabled={busy} onClick={edit}><Pencil/>Editar</Button>}
      {details&&<Button size="sm" variant="ghost" disabled={busy} onClick={details}><SlidersHorizontal/>Detalles y acciones</Button>}
    </div>
   </details>{children}</>;
 }
 return <article className="ma2-package" aria-label={title+" #"+number}>
  <button type="button" className="mp-header" aria-expanded={open} onClick={()=>toggle(!open)}>
   <span className="mp-tv"><Tv/></span>
   <span className="mp-main"><strong>{title==="Disney+ Anual + ViX Anual"?<>Disney+ Anual +<br/>ViX Anual</>:title}</strong><span className="mp-kind"><span>Completa</span> #{number}</span>
   <span>Vencimiento del cliente ·<br/>{expiry||"Se calcula al entregar"}</span>
   <span>{accounts.length} cuentas vinculadas</span></span>
   <span className="mp-state"><i data-ready={status==="Disponible"}/>{status}<ChevronUp style={{transform:open?"":"rotate(180deg)"}}/></span>
  </button>
  {open&&<><div className="mp-box">{accounts.map((a,i)=><div key={i}>
   <strong>{a.platform}</strong><span>{a.username}</span><span>Contraseña: ••••••••</span>
   <small>Vigencia original del proveedor</small>
  </div>)}</div>
  {details&&<div className="mp-actions">
   <button type="button" disabled={!assign||busy} onClick={assign}>Asignar</button>
   <button type="button" disabled={!edit||busy} onClick={edit}><Pencil/>Editar</button>
   <button type="button" disabled={busy} onClick={details}><SlidersHorizontal/>Detalles y acciones</button>
  </div>}{children}</>}
 </article>
}
