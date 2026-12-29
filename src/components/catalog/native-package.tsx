import {useState} from "react";
import {PackageCard} from "./package-card";
import {nativePackageAccess,stockAdminHistory} from "@/lib/stock/stock.functions";
import type {StockItem} from "@/lib/stock/types";
export function NativePackage({item,code,busy,status,assign,details,refresh}:{item:StockItem;code:string;busy:boolean;status:string;assign?:()=>void;details:()=>void;refresh:()=>Promise<void>}){
 const [panel,setPanel]=useState<"edit"|"details"|"warranty"|"history"|"">(""),[index,setIndex]=useState(0),[user,setUser]=useState(""),[pass,setPass]=useState(""),[fee,setFee]=useState("0"),[error,setError]=useState(""),[saving,setSaving]=useState(false),[events,setEvents]=useState<{id:string;action:string;detail:string;createdAt:string}[]>([]);
 const access=item.packageAccesses||[],available=item.status==="available";
 function choose(i:number,mode:"edit"|"warranty"){setIndex(i);setUser(mode==="edit"?access[i].username:"");setPass("");setFee("0");setPanel(mode);setError("");}
 async function save(){
  if(saving||!user.trim()||(panel==="warranty"&&!pass)||!/^\d{1,7}([.,]\d{1,2})?$/.test(fee))return;
  setSaving(true);setError("");
  try{await nativePackageAccess({data:{code,id:item.id,version:item.updatedAt,action:panel==="warranty"?"warranty":"edit",index,username:user,password:pass,cents:panel==="warranty"?Math.round(Number(fee.replace(",","."))*100):0}});setPanel("");await refresh();}
  catch{setError("No se guardó el acceso. Actualiza el paquete y revisa los datos.");}finally{setSaving(false);}
 }
 return <PackageCard title={item.platform==="Disney + ViX Premium anual"?"Disney+ Anual + ViX Anual":item.platform} number={item.id.slice(-6).toUpperCase()} status={status}
  expiry={available?undefined:item.expiresOn||"Por confirmar"} accounts={access.map(a=>({platform:a.platform==="Disney Anual"?"Disney+ Anual":a.platform==="ViX Premium Anual"?"ViX Anual":a.platform,username:a.username,providerExpiresOn:item.providerExpiresOn}))}
  busy={busy||saving} assign={assign} edit={available?()=>choose(0,"edit"):details} details={()=>setPanel(panel?"":"details")}>
  {panel&&<section className="grid gap-3 border-t bg-white p-4 text-sm text-slate-900">
   {(panel==="edit"||panel==="warranty")&&<>
    <strong>{panel==="edit"?"Editar acceso":"Garantía · reemplazo individual"}</strong>
    <label>Servicio<select className="block w-full rounded border bg-white p-2" value={index} onChange={e=>choose(Number(e.target.value),panel)}>{access.map((a,i)=><option key={i} value={i}>{a.platform}</option>)}</select></label>
    <label>Usuario<input autoComplete="off" className="block w-full rounded border bg-white p-2" value={user} onChange={e=>setUser(e.target.value)}/></label>
    <label>Contraseña<input type="password" autoComplete="new-password" placeholder={panel==="edit"?"Vacía conserva la actual":""} className="block w-full rounded border bg-white p-2" value={pass} onChange={e=>setPass(e.target.value)}/></label>
    {panel==="warranty"&&<label>Costo adicional MXN<input inputMode="decimal" className="block w-full rounded border bg-white p-2" value={fee} onChange={e=>setFee(e.target.value)}/></label>}
    <button type="button" disabled={saving||!user.trim()||panel==="warranty"&&!pass} onClick={()=>void save()}>Guardar acceso {panel==="warranty"?"sin cambiar vigencia":""}</button>
   </>}
   {panel==="details"&&<>
    <p>{item.clientName} · {item.deliveredOn||"Sin entregar"} · {item.expiresOn||"Sin asignar"}</p>
    {access.map((a,i)=><div key={i}><strong>{a.platform}</strong>{!available&&["assigned","provider_replacement"].includes(item.status)&&<button className="block" type="button" onClick={()=>choose(i,"warranty")}>Reemplazar {a.platform}</button>}</div>)}
    <button type="button" onClick={details}>Administrar entrega, notas y renovación</button>
    <button type="button" onClick={async()=>{try{setEvents(await stockAdminHistory({data:{code,id:item.id}}));setPanel("history")}catch{setError("No se pudo consultar el historial")}}}>Historial del paquete</button>
   </>}
   {panel==="history"&&(!events.length?"Sin movimientos":events.map(e=><p key={e.id}>{e.createdAt.slice(0,10)} · {e.action} · {e.detail}</p>))}
   {error&&<span role="alert">{error}</span>}
   <button type="button" disabled={saving} onClick={()=>setPanel("")}>Cerrar</button>
  </section>}
 </PackageCard>;
}
