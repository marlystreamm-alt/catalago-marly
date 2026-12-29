import {useState,type ReactNode} from "react";
import {Tv,Pencil,SlidersHorizontal,ChevronUp} from "lucide-react";
import "./package-card.css";
type Access={platform:string;username:string;providerExpiresOn?:string|null};
export type PackageProps={title:string;number:string;status:string;expiry?:string;accounts:Access[];assign?:()=>void;edit?:()=>void;details?:()=>void;busy?:boolean;children?:ReactNode};
export function PackageCard({title,number,status,expiry,accounts,assign,edit,details,busy,children}:PackageProps){
 const [open,toggle]=useState(true);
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
