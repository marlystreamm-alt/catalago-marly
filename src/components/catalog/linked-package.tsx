import {useState,type ReactNode} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Copy,MessageCircle,Pencil,PackageCheck,History,Flag,RefreshCw,Save} from "lucide-react";
import {copyText} from "@/lib/browser/clipboard";
import {stockCredentialsText} from "@/lib/stock/delivery-panel";
import {toast} from "sonner";
import {PackageStockModal,PackageAccessSummary,PackageFinancialSummary,PackageEditFields,PackagePicker} from "./package-stock-modal";
import type {PackageDeliverySummaryProps} from "@/components/workspace/package-delivery-summary";
import {PackageCard} from "./package-card";
import {pairWarranty,packageAction,stockAdminHistory} from "@/lib/stock/stock.functions";
import type {pairedInventory,PairSelection} from "@/lib/stock/paired-inventory";
import {ReportAccountButton} from "@/components/workspace/support-panel";
import {RenewStockForm} from "@/components/workspace/stock-validity-form";
type Row=ReturnType<typeof pairedInventory>["all"][number];
export function LinkedPackage({row,code,busy,assign,refresh,status,clientId,extra,stockMode,delivery}:{stockMode?:boolean;delivery?:PackageDeliverySummaryProps;extra?:ReactNode;row:Row;code:string;busy:boolean;assign?:(p:PairSelection)=>void;refresh:()=>Promise<void>;status:string;clientId?:string}){
 const {pair,disney:a,vix:b}=row;
 const [panel,set]=useState(""),[error,fail]=useState(""),[saving,lock]=useState(false);
 const [events,show]=useState<{label:string;action:string;detail:string;createdAt:string}[]>([]);
 const [users,setUsers]=useState(["",""]),[passwords,setPasswords]=useState(["",""]);
 const [notes,change]=useState([a?.notes||"",b?.notes||""]);
 const [target,select]=useState(0),[fee,charge]=useState("0");
 const number=String(pair.numero).padStart(2,"0");
 if(!a||!b)return <p role="alert">Paquete #{number} · Actualiza el inventario para recuperar ambos accesos.</p>;
 const units=[a,b], names=["Disney+ Anual","ViX Anual"], ids:[string,string]=[a.id,b.id];
 const dates=[...new Set(units.map(x=>x.expiresOn).filter(Boolean))];
 const open=(next:string)=>{if(next!=="edit")setPasswords(["",""]);fail("");set(next)};
 const save=async(action:"edit"|"renew",expiry?:string,move?:string)=>{
  if(saving)return false;
  lock(true);fail("");
  try{
   await packageAction({data:{code,numero:pair.numero,ids,versions:[a.updatedAt,b.updatedAt],action,expiry,move,access:pair.pending&&action==="edit"?users.map((username,i)=>({username,password:passwords[i]})):undefined,notes:action==="edit"?notes:undefined}});
   open("");await refresh();return true;
  }catch(e){fail(e instanceof Error?e.message:"Actualiza el inventario.");return false}finally{lock(false)}
 };
 const history=async()=>{
  lock(true);fail("");
  try{
   const rows=await Promise.all(ids.map(async(id,i)=>(await stockAdminHistory({data:{code,id}})).map(x=>({...x,label:names[i]}))));
   show(rows.flat().sort((x,y)=>y.createdAt.localeCompare(x.createdAt)));open("history");
  }catch{fail("No se pudo recuperar el historial completo.")}finally{lock(false)}
 };
 const startEdit=()=>{select(0);setUsers([a.username,b.username]);setPasswords(["",""]);change([a.notes,b.notes]);open("edit")};
 const assignPair=assign&&row.ready?()=>{open("");assign({ids,number:pair.numero,clientId})}:undefined;
 const copyPair=async(whatsapp=false)=>{try{const body=units.map(stockCredentialsText).join("\n\n");await copyText(whatsapp?`Hola ${a.clientName||""}, aquí tienes tus accesos:\n\n${body}${dates[0]?"\nVence: "+dates.join(" / "):""}`:body);toast.success(whatsapp?"Mensaje para WhatsApp copiado":"Accesos copiados");}catch{fail("No se pudieron copiar los accesos.")}};
 const startWarranty=(i:number)=>{select(i);charge("0");setUsers(["",""]);setPasswords(["",""]);open("warranty")};
 const doWarranty=async()=>{if(saving||!users[0].trim()||!passwords[0]||!/^\d{1,7}([.,]\d{1,2})?$/.test(fee))return;lock(true);fail("");try{await pairWarranty({data:{code,numero:pair.numero,ids,versions:[a.updatedAt,b.updatedAt],target:units[target].id,username:users[0],password:passwords[0],cents:Math.round(Number(fee.replace(",","."))*100)}});open("");await refresh();}catch{fail("Actualiza el paquete y revisa la entrega antes de volver a intentar.")}finally{lock(false)}};
 if(stockMode||delivery)return <PackageCard stockMode={stockMode} delivery={delivery} title="Disney+ Anual + ViX Anual" number={number} busy={busy||saving} status={status}
   expiry={pair.pending?undefined:dates.join(" / ")||"Por confirmar"} accounts={units.map((u,i)=>({platform:names[i],username:u.username,providerExpiresOn:u.providerExpiresOn}))}
   assign={assignPair} edit={startEdit} details={()=>open("details")}>
   <PackageStockModal mode={panel} title={`Disney+ Anual + ViX Anual · #${number}`} busy={saving} close={()=>open("")}>
    {panel==="details"&&<>
     <PackageAccessSummary units={units.map((u,i)=>({name:names[i],username:u.username,providerExpiresOn:u.providerExpiresOn,expiresOn:u.expiresOn}))} available={pair.pending}/>
     <PackageFinancialSummary cost={units.some(u=>u.cost===null)?null:units.reduce((n,u)=>n+(u.cost||0),0)} price={units.reduce((n,u)=>n+u.salePrice,0)}/>
     <div className="ma2-stock-action-grid grid grid-cols-4 gap-1.5">
      <Button variant="outline" onClick={()=>void copyPair()}><Copy/>Credenciales</Button>
      <Button variant="outline" onClick={()=>void copyPair(true)}><MessageCircle/>WhatsApp</Button>
      <Button variant="outline" onClick={startEdit}><Pencil/>Editar</Button>
      <Button variant="outline" disabled={!assignPair||saving} onClick={assignPair}><PackageCheck/>Asignar</Button>
      <Button variant="outline" disabled={saving} onClick={()=>void history()}><History/>Historial</Button>
      <Button variant="outline" onClick={()=>open("report")}><Flag/>Reportar</Button>
      {!pair.pending&&<Button variant="outline" onClick={()=>open("renew")}><RefreshCw/>Renovar</Button>}
      {!pair.pending&&<Button variant="outline" onClick={()=>open("warranties")}><RefreshCw/>Reemplazar</Button>}
     </div>{extra}
    </>}
    {panel==="edit"&&<>
     <PackagePicker names={names} index={target} onChange={select}/>
     <PackageEditFields item={units[target]} name={names[target]} username={users[target]} password={passwords[target]} notes={notes[target]} canEdit={pair.pending}
      onUser={v=>setUsers(prev=>prev.map((x,i)=>i===target?v:x))} onPassword={v=>setPasswords(prev=>prev.map((x,i)=>i===target?v:x))} onNotes={v=>change(prev=>prev.map((x,i)=>i===target?v:x))}/>
     <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2"><Button variant="outline" type="button" disabled={saving} onClick={()=>open("")}>Cancelar</Button><Button type="button" disabled={saving} onClick={()=>void save("edit")}><Save/>Guardar cambios</Button></div>
    </>}
    {panel==="report"&&<div className="grid gap-2">{units.map((u,i)=><div key={u.id} className="flex items-center justify-between gap-2"><strong>{names[i]}</strong><ReportAccountButton stockId={u.id} compact/></div>)}<Button variant="outline" onClick={()=>open("details")}>Volver</Button></div>}
    {panel==="warranties"&&<div className="grid gap-2">{names.map((name,i)=><Button key={name} variant="outline" onClick={()=>startWarranty(i)}>Reemplazar {name}</Button>)}<Button variant="outline" onClick={()=>open("details")}>Volver</Button></div>}
    {panel==="warranty"&&<div className="grid gap-3"><strong>{names[target]}</strong><label>Nuevo usuario<Input autoComplete="off" value={users[0]} onChange={e=>setUsers([e.target.value,""])}/></label><label>Nueva contraseña<Input type="password" autoComplete="new-password" value={passwords[0]} onChange={e=>setPasswords([e.target.value,""])}/></label><label>Costo adicional MXN<Input inputMode="decimal" value={fee} onChange={e=>charge(e.target.value)}/></label><Button disabled={saving||!users[0].trim()||!passwords[0]||!/^\d{1,7}([.,]\d{1,2})?$/.test(fee)} onClick={()=>void doWarranty()}>Confirmar reemplazo sin cambiar vigencia</Button><Button variant="outline" onClick={()=>open("details")}>Volver</Button></div>}
    {panel==="renew"&&<RenewStockForm expiresOn={dates.sort().at(-1)||null} providerExpiresOn={units.map(x=>x.providerExpiresOn).filter(Boolean).sort()[0]||null} durationMonths={12} onConfirm={(date,move)=>save("renew",date,move)}/>}
    {panel==="history"&&<div className="grid gap-2">{!events.length?"Sin movimientos":events.map((x,i)=><p className="break-words text-sm" key={i}>{x.createdAt.slice(0,10)} · {x.label} · {x.action} · {x.detail}</p>)}<Button variant="outline" onClick={()=>open("details")}>Volver</Button></div>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   </PackageStockModal>
  </PackageCard>;
 return <PackageCard title="Disney+ Anual + ViX Anual" number={number} busy={busy||saving} status={status}
  expiry={pair.pending?undefined:dates.join(" / ")||"Por confirmar"}
  accounts={units.map((x,i)=>({platform:names[i],username:x.username,providerExpiresOn:x.providerExpiresOn}))}
  assign={assign&&row.ready?()=>assign({ids,number:pair.numero,clientId}):undefined}
  edit={()=>{setUsers([a.username,b.username]);setPasswords(["",""]);change([a.notes,b.notes]);open("edit")}} details={()=>open(panel?"":"details")}>
  {panel&&<section className="grid gap-3 border-t bg-white p-4 text-sm text-slate-900">
   <strong>Paquete #{number} {a.clientName&&"· "+a.clientName}</strong>
   {panel==="edit"&&<>{units.map((u,i)=><div key={u.id} className="grid gap-2"><b>{names[i]}</b>
    {pair.pending&&<><label>Usuario<input className="block w-full rounded border bg-white p-2" autoComplete="off" value={users[i]} maxLength={250} onChange={e=>setUsers(users.map((v,j)=>i===j?e.target.value:v))}/></label>
    <label>Nueva contraseña<input type="password" autoComplete="new-password" className="block w-full rounded border bg-white p-2" value={passwords[i]} maxLength={500} placeholder="Vacía conserva la actual" onChange={e=>setPasswords(passwords.map((v,j)=>i===j?e.target.value:v))}/></label></>}
    <label>Notas privadas<textarea className="block w-full rounded border bg-white p-2" maxLength={1000} value={notes[i]} onChange={e=>change(notes.map((s,j)=>j===i?e.target.value:s))}/></label></div>)}
    <button type="button" disabled={saving} onClick={()=>void save("edit")}>Guardar paquete</button></>}
   {panel==="details"&&<>{extra}
    {units.map((u,i)=><div className="grid gap-1 break-words" key={u.id}><b>{names[i]}</b>
     {u.provider} {u.notes}<span>Vigencia original del proveedor · {u.providerExpiresOn||"Sin fecha"}</span><span>Garantía · {names[i]}</span><ReportAccountButton stockId={u.id} compact/>
     {!pair.pending&&<button type="button" disabled={saving} onClick={()=>{select(i);charge("0");setUsers(["",""]);open("warranty")}}>Reemplazar {names[i]}</button>}</div>)}
    {!pair.pending&&<button type="button" onClick={()=>open("renew")}>Renovar paquete</button>}
    <button type="button" disabled={saving} onClick={()=>void history()}>Historial del paquete</button></>}
   {panel==="warranty"&&<>
    <strong>Garantía · {names[target]} · Paquete #{number}</strong>
    <label>Nuevo usuario<input autoComplete="off" value={users[0]} onChange={e=>setUsers([e.target.value,""])}/></label>
    <label>Nueva contraseña<input type="password" autoComplete="new-password" value={passwords[0]} onChange={e=>setPasswords([e.target.value,""])}/></label>
    <label>Costo adicional MXN<input inputMode="decimal" value={fee} onChange={e=>charge(e.target.value)}/></label>
    <button type="button" disabled={saving||!users[0].trim()||!passwords[0]||!/^\d{1,7}([.,]\d{1,2})?$/.test(fee)} onClick={async()=>{
     if(saving)return;
     lock(true);fail("");
     try{
      await pairWarranty({data:{code,numero:pair.numero,ids,versions:[a.updatedAt,b.updatedAt],target:units[target].id,username:users[0],password:passwords[0],cents:Math.round(Number(fee.replace(",","."))*100)}});
      open("");await refresh();
     }catch{fail("Actualiza el paquete y revisa la entrega antes de volver a intentar.")}finally{lock(false)}
    }}>Confirmar reemplazo sin cambiar vigencia</button>
   </>}
   {panel==="renew"&&<RenewStockForm expiresOn={dates.sort().at(-1)||null} providerExpiresOn={units.map(x=>x.providerExpiresOn).filter(Boolean).sort()[0]||null} durationMonths={12} onConfirm={(date,move)=>save("renew",date,move)}/>}
   {panel==="history"&&(!events.length?"Sin movimientos":events.map((x,i)=><p className="break-words" key={i}>{x.createdAt.slice(0,10)} · {x.label} · {x.action} · {x.detail}</p>))}
   {error&&<span role="alert">{error}</span>}
   <button type="button" disabled={saving} onClick={()=>open("")}>Cerrar</button>
  </section>}
 </PackageCard>
}
