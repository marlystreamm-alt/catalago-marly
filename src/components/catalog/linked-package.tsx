import {useState,type ReactNode} from "react";
import {PackageCard} from "./package-card";
import {pairWarranty,packageAction,stockAdminHistory} from "@/lib/stock/stock.functions";
import type {pairedInventory,PairSelection} from "@/lib/stock/paired-inventory";
import {ReportAccountButton} from "@/components/workspace/support-panel";
import {RenewStockForm} from "@/components/workspace/stock-validity-form";
type Row=ReturnType<typeof pairedInventory>["all"][number];
export function LinkedPackage({row,code,busy,assign,refresh,status,clientId,extra}:{extra?:ReactNode;row:Row;code:string;busy:boolean;assign?:(p:PairSelection)=>void;refresh:()=>Promise<void>;status:string;clientId?:string}){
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
