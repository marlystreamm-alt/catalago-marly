import { ClientReports } from "./client-reports";
import { CustomerInvitation } from "./customer-invitation";
import { walletPost } from "@/lib/workspace/operations.functions";
import { customerCreditMode } from "@/lib/customer/credit-mode.functions";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {getSavedCode} from "@/lib/notify/client";
import {isGeneratedAccessEmail} from "@/lib/customer/identity-policy";
import {mainClientHistory,customerManageActive} from "@/lib/customer/manage.functions";
import {buildClientHistories,recentClientAssignment,type HistoryData} from "@/lib/customer/client-history";
import {money,STATUS,phoneNumber,type OpsRecord} from "@/lib/workspace/model";
import {deliveryDateKey} from "@/lib/stock/delivery-sort";
import {businessToday} from "@/lib/stock/duration";
import {ResourcePanel,errorText,type Entry} from "./resource-panel";

const empty:HistoryData={accounts:[],purchases:[],stock:[],released:[],orders:[],replacements:[]};
export function UnifiedClients({records,entries,reload,onAssign,onWallet}:{records:OpsRecord[];entries:Entry[];reload:()=>Promise<void>;onAssign:(id:string)=>void;onWallet:(id:string)=>void}){
 const [data,setData]=useState<HistoryData|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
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
 <p className="text-sm text-muted-foreground">Invita desde la ficha del cliente existente: abre <strong>Acceso web</strong> y elige «Generar invitación personal». El cliente registra su correo y contraseña; no generes otra ficha para el mismo cliente.</p>
 {error&&<p role="alert" className="text-sm text-destructive">{error} · <Button size="sm" variant="outline" onClick={()=>void refresh()}>Reintentar</Button></p>}
 {!data&&!error&&<p className="text-xs text-muted-foreground">Cargando historial y origen de clientes…</p>}
 {unlinked>0&&<p className="text-xs text-muted-foreground">{unlinked} pedidos sin cliente identificado. Se conservan en Pedidos para conciliación. Comprueba la referencia de compra y la ficha antes de vincular.</p>}
 {data&&<ClientReports records={displayRecords} histories={histories} entries={displayEntries}/>}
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
 {section==="access"&&data&&record.status==="active"&&(h.accounts.length===0||h.accounts.some(a=>a.active&&isGeneratedAccessEmail(a.email)))&&<CustomerInvitation key={record.id+":"+record.version} client={record} disabled={busy} legacy={h.accounts.length>0}/>}
 {section==="access"&&h.accounts.map(a=><details open key={a.id} className="seller-disclosure"><summary><span className="min-w-0 flex-1 text-sm font-semibold">Acceso web</span><span className="seller-badge">{a.active?"Activo":"Suspendido"}</span></summary><div className="seller-disclosure-body space-y-2"><p className="text-sm break-all">{a.email}</p>{isGeneratedAccessEmail(a.email)?<p className="text-xs">Acceso anterior. El titular puede sustituirlo por su propio correo mediante la invitación personal, sin perder su historial.</p>:<p className="text-xs">El titular recupera su contraseña desde «Olvidé mi contraseña» en Martgor.shop, usando su correo personal.</p>}
 <Button size="sm" variant="outline" disabled={busy} onClick={()=>{if(confirm(a.active?"¿Suspender acceso?":"¿Reactivar acceso?"))void run(async()=>{await customerManageActive({data:{code:getSavedCode(),accountId:a.id,active:!a.active}});});}}>{a.active?"Suspender":"Reactivar"}</Button></div></details>)}
 </div>;}}/>
 </div>;
}
