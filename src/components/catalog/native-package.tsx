import {useState} from "react";
import {PackageCard} from "./package-card";
import {PackageStockModal,PackageAccessSummary,PackageFinancialSummary,PackageEditFields,PackagePicker} from "./package-stock-modal";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Pencil,History,PackageCheck,Settings2,Save,Copy,MessageCircle,RefreshCw} from "lucide-react";
import {copyText} from "@/lib/browser/clipboard";
import {stockCredentialsText} from "@/lib/stock/delivery-panel";
import {toast} from "sonner";
import {nativePackageAccess,stockAdminHistory} from "@/lib/stock/stock.functions";
import type {StockItem} from "@/lib/stock/types";
export function NativePackage({item,code,busy,status,assign,details,refresh,stockMode}:{stockMode?:boolean;item:StockItem;code:string;busy:boolean;status:string;assign?:()=>void;details:()=>void;refresh:()=>Promise<void>}){
 const [panel,setPanel]=useState<"edit"|"details"|"warranty"|"history"|"">(""),[index,setIndex]=useState(0),[user,setUser]=useState(""),[pass,setPass]=useState(""),[fee,setFee]=useState("0"),[error,setError]=useState(""),[saving,setSaving]=useState(false),[events,setEvents]=useState<{id:string;action:string;detail:string;createdAt:string}[]>([]);
 const access=item.packageAccesses||[],available=item.status==="available";
 function choose(i:number,mode:"edit"|"warranty"){setIndex(i);setUser(mode==="edit"?access[i].username:"");setPass("");setFee("0");setPanel(mode);setError("");}
 async function save(){
  if(saving||!user.trim()||(panel==="warranty"&&!pass)||!/^\d{1,7}([.,]\d{1,2})?$/.test(fee))return;
  setSaving(true);setError("");
  try{await nativePackageAccess({data:{code,id:item.id,version:item.updatedAt,action:panel==="warranty"?"warranty":"edit",index,username:user,password:pass,cents:panel==="warranty"?Math.round(Number(fee.replace(",","."))*100):0}});setPanel("");await refresh();}
  catch{setError("No se guardó el acceso. Actualiza el paquete y revisa los datos.");}finally{setSaving(false);}
 }
 const displayTitle=item.platform==="Disney + ViX Premium anual"?"Disney+ Anual + ViX Anual":item.platform;
 const assignPack=assign?()=>{setPanel("");assign()}:undefined;
 const copyPackage=async(whatsapp=false)=>{try{const body=stockCredentialsText(item);await copyText(whatsapp?`Hola ${item.clientName||""}, aquí tienes tu acceso:\n\n${body}`:body);toast.success(whatsapp?"Mensaje para WhatsApp copiado":"Accesos copiados")}catch{setError("No se pudieron copiar los accesos")}};
 if(stockMode)return <PackageCard stockMode title={displayTitle} number={item.id.slice(-6).toUpperCase()} status={status} expiry={available?undefined:item.expiresOn||"Por confirmar"} accounts={access.map(a=>({platform:a.platform,username:a.username,providerExpiresOn:item.providerExpiresOn}))} busy={busy||saving} assign={assignPack} edit={available?()=>choose(0,"edit"):()=>setPanel("details")} details={()=>setPanel("details")}>
  <PackageStockModal mode={panel} title={displayTitle} busy={saving} close={()=>{setPanel("");setPass("");setError("")}}>
   {panel==="details"&&<>
    <PackageAccessSummary units={access.map(a=>({name:a.platform,username:a.username,providerExpiresOn:item.providerExpiresOn,expiresOn:item.expiresOn}))} available={available}/>
    <PackageFinancialSummary cost={item.cost} price={item.salePrice}/>
    <div className="ma2-stock-action-grid grid grid-cols-4 gap-1.5">
     <Button variant="outline" onClick={()=>void copyPackage()}><Copy/>Credenciales</Button><Button variant="outline" onClick={()=>void copyPackage(true)}><MessageCircle/>WhatsApp</Button>
     <Button variant="outline" disabled={!available} onClick={()=>choose(0,"edit")}><Pencil/>Editar</Button><Button variant="outline" disabled={!assignPack} onClick={assignPack}><PackageCheck/>Asignar</Button>
     <Button variant="outline" onClick={async()=>{try{setEvents(await stockAdminHistory({data:{code,id:item.id}}));setPanel("history")}catch{setError("No se pudo consultar el historial")}}}><History/>Historial</Button>
     <Button variant="outline" onClick={()=>{setPanel("");details()}}><Settings2/>Administrar</Button>
     {!available&&["assigned","provider_replacement"].includes(item.status)&&access.map((a,i)=><Button key={i} variant="outline" onClick={()=>choose(i,"warranty")}><RefreshCw/>Reemplazar {a.platform}</Button>)}
    </div>
   </>}
   {panel==="edit"&&<>
    <PackagePicker names={access.map(a=>a.platform)} index={index} onChange={i=>choose(i,"edit")}/>
    <PackageEditFields item={item} name={access[index]?.platform||""} username={user} password={pass} canEdit={available} onUser={setUser} onPassword={setPass}/>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2"><Button variant="outline" disabled={saving} onClick={()=>setPanel("")}>Cancelar</Button><Button disabled={saving||!user.trim()} onClick={()=>void save()}><Save/>Guardar cambios</Button></div>
   </>}
   {panel==="warranty"&&<div className="grid gap-3"><strong>{access[index]?.platform}</strong><label>Nuevo usuario<Input autoComplete="off" value={user} onChange={e=>setUser(e.target.value)}/></label><label>Nueva contraseña<Input type="password" autoComplete="new-password" value={pass} onChange={e=>setPass(e.target.value)}/></label><label>Costo adicional MXN<Input inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label><Button disabled={saving||!user.trim()||!pass} onClick={()=>void save()}>Guardar acceso sin cambiar vigencia</Button></div>}
   {panel==="history"&&<div className="grid gap-2">{!events.length?"Sin movimientos":events.map(e=><p key={e.id}>{e.createdAt.slice(0,10)} · {e.action} · {e.detail}</p>)}<Button variant="outline" onClick={()=>setPanel("details")}>Volver</Button></div>}
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </PackageStockModal>
 </PackageCard>;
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
