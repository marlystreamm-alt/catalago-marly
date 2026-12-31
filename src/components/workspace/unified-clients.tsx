import { walletPost, opsMergeMainClients } from "@/lib/workspace/operations.functions";
import { customerCreditMode } from "@/lib/customer/credit-mode.functions";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {getSavedCode} from "@/lib/notify/client";
import {copyText} from "@/lib/browser/clipboard";
import {mainClientHistory,customerManageActive,customerManageReset,customerManageGenerateAccess,customerManageGenerateNewAccess} from "@/lib/customer/manage.functions";
import {buildClientHistories,recentClientAssignment,type HistoryData} from "@/lib/customer/client-history";
import {money,STATUS,phoneNumber,type OpsRecord} from "@/lib/workspace/model";
import {deliveryDateKey} from "@/lib/stock/delivery-sort";
import {businessToday} from "@/lib/stock/duration";
import {ResourcePanel,errorText,type Entry} from "./resource-panel";

function accessMessage(email:string,password:string){
 return ["✨ MI TIENDA MA² ✨","🌐 Acceso: https://martgor.shop","📧 Correo: "+email,"🔑 Contraseña: "+password,"💜 Gracias por tu preferencia."].join("\n");
}
function AccessSheet({email,password,phone,onHide}:{email:string;password:string;reference?:string;phone?:string;onHide:()=>void}){
 const message=accessMessage(email,password),number=(phone||"").replace(/\D/g,"");
 return <div className="rounded-lg border p-3 space-y-2"><p className="text-xs">Entrega estos datos únicamente al titular. La contraseña no se mostrará de nuevo.</p><p className="break-all">{email}</p><code className="break-all">{password}</code><div className="flex flex-wrap gap-2"><Button size="sm" onClick={()=>void copyText(message)}>Copiar ficha completa</Button><Button size="sm" variant="outline" asChild><a href={`https://wa.me/${number}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a></Button><Button size="sm" variant="ghost" onClick={onHide}>Ocultar</Button></div></div>;
}
const empty:HistoryData={accounts:[],purchases:[],stock:[],released:[],orders:[],replacements:[]};
export function UnifiedClients({records,entries,reload,onAssign,onWallet}:{records:OpsRecord[];entries:Entry[];reload:()=>Promise<void>;onAssign:(id:string)=>void;onWallet:(id:string)=>void}){
 const [data,setData]=useState<HistoryData|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[temporary,setTemporary]=useState<{id:string;password:string;email?:string;reference?:string}|null>(null);
 const [mergeOpen,setMergeOpen]=useState(false),[sourceId,setSourceId]=useState(""),[targetId,setTargetId]=useState("");
 const requests=useRef(new Map<string,string>());
 const refresh=useCallback(async()=>{try{setData(await mainClientHistory({data:{code:getSavedCode()}}));setError("");}catch(e){setError(errorText(e));}},[]);
 useEffect(()=>{void refresh();},[refresh]);
 const refreshAll=async()=>{await Promise.all([reload(),refresh()]);};
 const run=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);try{await fn();await refreshAll();}catch(e){toast.error(errorText(e));}finally{setBusy(false);}};
 // Each existing contact keeps its own identity and wallet. Ambiguous records remain visible.
 const displayRecords = records;
 const displayEntries = entries;
 const histories=useMemo(()=>buildClientHistories(records,data||empty),[records,data]);
 const unlinked=data?data.orders.length-[...histories.values()].reduce((count,h)=>count+h.rows.filter(r=>r.id.startsWith("order:")).length,0):0;
 return <div className="space-y-3">
 <Button size="sm" disabled={busy||Boolean(temporary)} onClick={()=>void run(async()=>{const r=await customerManageGenerateNewAccess({data:{code:getSavedCode()}});setTemporary(r);toast.success("Acceso generado");})}>Generar acceso automático</Button>
 <Button size="sm" variant="outline" disabled={busy} onClick={()=>setMergeOpen(value=>!value)}>Unificar clientes</Button>
 {mergeOpen&&<form className="grid gap-2 rounded-lg border p-3" onSubmit={event=>{
    event.preventDefault();
    const source=displayRecords.find(r=>r.id===sourceId&&r.module==="clients"),target=displayRecords.find(r=>r.id===targetId&&r.module==="clients");
    if(!source||!target||source.id===target.id||busy)return;
    if(!confirm(`¿Confirmas que son la misma persona? Se conservará ${target.title} y se unificará el historial de ${source.title}.`))return;
    void run(async()=>{
      await opsMergeMainClients({data:{code:getSavedCode(),sourceId:source.id,targetId:target.id,sourceVersion:source.version,targetVersion:target.version,confirmed:true}});
      setMergeOpen(false);setSourceId("");setTargetId("");toast.success("Clientes unificados");
    });
 }}>
 <label className="grid gap-1 text-sm">Ficha duplicada<select required value={sourceId} onChange={e=>setSourceId(e.target.value)} className="rounded-lg border bg-background p-2"><option value="">Seleccionar</option>{displayRecords.filter(r=>r.module==="clients"&&r.status==="active"&&r.id!==targetId).map(r=><option key={r.id} value={r.id}>{r.title} · {r.data.whatsapp}</option>)}</select></label>
 <label className="grid gap-1 text-sm">Ficha que se conserva<select required value={targetId} onChange={e=>setTargetId(e.target.value)} className="rounded-lg border bg-background p-2"><option value="">Seleccionar</option>{displayRecords.filter(r=>r.module==="clients"&&r.status==="active"&&r.id!==sourceId).map(r=><option key={r.id} value={r.id}>{r.title} · {r.data.whatsapp}</option>)}</select></label>
 <Button type="submit" disabled={busy||!sourceId||!targetId}>Unificar</Button></form>}
 {temporary?.email&&<AccessSheet email={temporary.email} password={temporary.password} reference={temporary.reference} phone={displayRecords.find(record=>data?.accounts.some(a=>a.client_id===record.id&&a.email===temporary.email))?.data.whatsapp} onHide={()=>setTemporary(null)}/>}
 {error&&<p role="alert" className="text-sm text-destructive">{error} · <Button size="sm" variant="outline" onClick={()=>void refresh()}>Reintentar</Button></p>}
 {!data&&!error&&<p className="text-xs text-muted-foreground">Cargando historial y origen de clientes…</p>}
 {unlinked>0&&<p className="text-xs text-muted-foreground">{unlinked} pedidos sin cliente identificado. Se conservan en Pedidos; revisa su WhatsApp para vincularlos.</p>}
 <ResourcePanel module="clients" records={displayRecords} entries={displayEntries} reload={refreshAll} onAssign={onAssign} onWallet={onWallet}
 clientOrigin={data?record=>[...(histories.get(record.id)?.origins||[])]:undefined}
 clientActivity={data?record=>recentClientAssignment(record.createdAt,histories.get(record.id)?.rows||[],businessToday()):undefined}
 clientMatch={(record,query)=>Boolean(histories.get(record.id)?.accounts.some(a=>String(a.email).toLowerCase().includes(query.toLowerCase())))}
 clientExtras={(record,section)=>{const h=histories.get(record.id);if(!h)return null;const wallet=displayEntries.filter(e=>e.client_id===record.id&&(e.kind!=="purchase"||Boolean(e.note.startsWith("Pedido web por encargo · ")&&!data?.orders.some(o=>o.notification_order_id===e.request_id)&&!data?.purchases.some(p=>p.id===e.request_id)))).map(e=>({id:`wallet:${e.id}`,title:e.kind==="recharge"?"Recarga":e.kind==="refund"?"Reembolso":e.kind==="credit"?"Crédito":e.kind==="repayment"?"Abono de crédito":e.kind==="purchase"?"Compra web por encargo":"Movimiento de saldo",date:e.created_at,kind:"Saldo",detail:e.note,amount:Number(e.amount_cents)/100,expires:null}));const timeline=[...h.rows,...wallet].sort((a,b)=>deliveryDateKey(b.date).localeCompare(deliveryDateKey(a.date)));return <div className="mt-2 space-y-2">
 {section==="history"&&<details open className="seller-disclosure"><summary><span className="flex-1 text-sm font-semibold">Historial de cliente</span><span className="seller-badge">{timeline.length}</span></summary><div className="seller-disclosure-body space-y-2">{!data?<p className="text-xs text-muted-foreground">Historial aún no disponible.</p>:!timeline.length?<p className="text-xs text-muted-foreground">Sin movimientos registrados.</p>:timeline.map(row=><article key={row.id} className="rounded-lg border p-2 text-sm"><div className="flex gap-2 justify-between"><strong className="min-w-0 break-words">{row.title}</strong>{typeof row.amount==="number"&&Number.isFinite(row.amount)&&<b className="shrink-0">{money(row.amount)}</b>}</div><p className="text-xs text-muted-foreground">{row.kind} · {row.date?deliveryDateKey(row.date).slice(0,10).split("-").reverse().join("/"):"Sin fecha"}{row.expires?` · Vence ${row.expires}`:""}</p><p className="text-xs break-words">{STATUS[row.detail]||row.detail}</p></article>)}</div></details>}
 {section==="payments"&&<div className="space-y-2">
  <form className="grid gap-2" onSubmit={event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form),amount=Number(values.get("amount")),note=String(values.get("note")||"");
    const kind=values.get("kind")==="repayment"?"repayment":"recharge";
    if(busy||!confirm(`¿Registrar ${money(amount)} para ${record.title}?`))return;
    void run(async()=>{
      const key=`${record.id}:${kind}:${amount}:${note}`;
      const requestId=requests.current.get(key)||crypto.randomUUID();
      requests.current.set(key,requestId);
      await walletPost({data:{code:getSavedCode(),clientId:record.id,kind,amount,note,requestId}});
      requests.current.delete(key);
      form.reset();
      toast.success("Abono registrado");
    });
  }}>
    <label className="seller-field">Tipo de abono
      <select name="kind" className="buyer-select">
        <option value="recharge">Acreditar saldo</option>
        <option value="repayment">Abonar al crédito pendiente</option>
      </select>
    </label>
    <label className="seller-field">Importe MXN<Input name="amount" type="number" min="0.01" max="1000000" step="0.01" required/></label>
    <label className="seller-field">Referencia o motivo<Input name="note" minLength={3} maxLength={400} required/></label>
    <Button size="sm" disabled={busy||record.status!=="active"}>Registrar abono</Button>
  </form>
  <details className="seller-disclosure"><summary>Movimientos de la cuenta</summary><div className="seller-disclosure-body space-y-1">
    {displayEntries.filter(e=>e.client_id===record.id).map(e=><p key={e.id} className="text-xs"><b>{money(Number(e.amount_cents)/100)}</b> · {e.note}</p>)}
  </div></details>
 </div>}
 {section==="options"&&(!record.data.shopId||record.data.shopId==="main")&&
  <label className="seller-field">Método de acreditación
    <select className="buyer-select" disabled={busy} value={record.creditMode||"automatic"} onChange={event=>{
      const mode=event.target.value==="manual"?"manual":"automatic";
      void run(async()=>{await customerCreditMode({data:{code:getSavedCode(),clientId:record.id,mode}});toast.success("Método de acreditación guardado");});
    }}><option value="automatic">Automático</option><option value="manual">Manual</option></select>
  </label>}
 {section==="access"&&data&&h.accounts.length===0&&record.status==="active"&&<div className="space-y-2">
   <p className="text-xs text-muted-foreground">Se generará una contraseña temporal para entregarla al cliente.</p>
   <form className="flex flex-wrap gap-2" onSubmit={event=>{
     event.preventDefault();
     const email=String(new FormData(event.currentTarget).get("email")||"").trim();
     void run(async()=>{
       const r=await customerManageGenerateAccess({data:{code:getSavedCode(),clientId:record.id,email}});
       setTemporary(r);
       toast.success("Acceso creado con el correo del cliente");
     });
   }}>
     <Input type="email" name="email" required maxLength={160} defaultValue={record.data.email||""} placeholder="Correo del cliente" aria-label="Correo del cliente"/>
     <Button size="sm" disabled={busy||Boolean(temporary)}>Activar con correo</Button>
   </form>
   <Button size="sm" variant="outline" disabled={busy||Boolean(temporary)} onClick={()=>void run(async()=>{
     const r=await customerManageGenerateAccess({data:{code:getSavedCode(),clientId:record.id}});
     setTemporary(r);toast.success("Acceso generado");
   })}>Generar correo de acceso</Button>
 </div>}
 {section==="access"&&h.accounts.map(a=><details open key={a.id} className="seller-disclosure"><summary><span className="min-w-0 flex-1 text-sm font-semibold">🌎 Acceso web</span><span className="seller-badge">{a.active?"Activo":"Suspendido"}</span></summary><div className="seller-disclosure-body space-y-2">{!(temporary&&!temporary.email&&temporary.id===a.id)&&<><p className="text-sm break-all">{a.email}</p></>}{a.must_change&&<p className="text-xs">Cambio de contraseña pendiente</p>}{temporary&&!temporary.email&&temporary.id===a.id&&<AccessSheet email={a.email} password={temporary.password} reference={record.clientReference||temporary.reference} phone={record.data.whatsapp} onHide={()=>setTemporary(null)}/>} 

 <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy||Boolean(temporary)} onClick={()=>{if(confirm("¿Verificaste la identidad? Se cerrarán sus sesiones y se creará una contraseña temporal."))void run(async()=>{const r=await customerManageReset({data:{code:getSavedCode(),accountId:a.id}});setTemporary({id:a.id,password:r.password});});}}>Recuperar acceso</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>{if(confirm(a.active?"¿Suspender acceso?":"¿Reactivar acceso?"))void run(async()=>{await customerManageActive({data:{code:getSavedCode(),accountId:a.id,active:!a.active}});});}}>{a.active?"Suspender":"Reactivar"}</Button></div></div></details>)}
 </div>;}}/>
 </div>;
}
