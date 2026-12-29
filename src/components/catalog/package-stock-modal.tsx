import type {ReactNode} from "react";
import {Boxes,CalendarDays,KeyRound} from "lucide-react";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {StockPlatformMark} from "@/components/workspace/stock-platform-mark";
import {deliveryDateLabel} from "@/lib/stock/delivery-sort";
import type {StockItem} from "@/lib/stock/types";
const money=new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format;
export const dateLabel=(s?:string|null)=>deliveryDateLabel(s)||"Sin fecha";
export function PackageStockModal({title,mode,close,busy,children}:{title:string;mode:string;close:()=>void;busy?:boolean;children:ReactNode}){
 const editor=mode==="edit"||mode==="warranty";
 return <Dialog open={Boolean(mode)} onOpenChange={v=>{if(!v&&!busy)close()}}>
  <DialogContent className={editor?"ma2-stock-editor max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-2xl gap-3 overflow-x-hidden overflow-y-auto rounded-2xl bg-card p-3 sm:p-5":"ma2-stock-actions max-h-[90dvh] w-[calc(100%_-_1rem)] max-w-xl gap-2.5 overflow-y-auto rounded-2xl p-2.5 sm:p-4"} onEscapeKeyDown={e=>{if(busy)e.preventDefault()}} onPointerDownOutside={e=>{if(busy)e.preventDefault()}}>
   <DialogHeader className={editor?"ma2-stock-band pr-10 text-left":"pr-7 text-left"}><DialogTitle className="flex items-center gap-2">{editor?<Boxes className="size-4 shrink-0"/>:<StockPlatformMark name={title} kind="complete" months={12}/>} {mode==="edit"?"Editar cuenta":mode==="warranty"?"Garantía · reemplazo individual":mode==="history"?"Historial del paquete":mode==="renew"?"Renovar paquete":title}</DialogTitle><DialogDescription className={editor?undefined:"sr-only"}>{editor?"Edita los datos del registro sin separar el paquete.":"Acciones y datos privados del paquete."}</DialogDescription></DialogHeader>
   {children}
  </DialogContent>
 </Dialog>
}
export function PackageFinancialSummary({cost,price}:{cost:number|null;price:number}){
 return <div className="grid grid-cols-3 gap-1.5 text-center">
  <div className="ma2-stock-summary ma2-stock-cost"><span>Costo</span><strong>{cost===null?"Sin capturar":money(cost)}</strong></div>
  <div className="ma2-stock-summary ma2-stock-price"><span>Precio de venta</span><strong>{money(price)}</strong></div>
  <div className="ma2-stock-summary ma2-stock-profit"><span>Ganancia estimada</span><strong>{cost===null||!price?"—":money(price-cost)}</strong></div>
 </div>
}
export function PackageAccessSummary({units,available}:{units:{name:string;username:string;providerExpiresOn?:string|null;expiresOn?:string|null}[];available:boolean}){
 return <div className="grid gap-2">{units.map((u,i)=><section key={i} className="grid gap-1.5">
   <strong className="flex items-center gap-2 text-sm"><StockPlatformMark name={u.name} kind="complete" months={12}/>{u.name}</strong>
   <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5 text-center">
    <div className="ma2-stock-summary"><span>Usuario / Correo</span><strong className="ma2-account-address break-all">{u.username||"Sin registrar"}</strong></div>
    <div className="ma2-stock-summary"><span>Vigencia del proveedor</span><strong>{dateLabel(u.providerExpiresOn)}</strong></div>
    <div className="ma2-stock-summary"><span>Vigencia del cliente</span><strong>{available?"Al entregar":dateLabel(u.expiresOn)}</strong></div>
   </div>
 </section>)}</div>
}
export function PackageEditFields({item,name,username,password,notes,canEdit,onUser,onPassword,onNotes}:{item:StockItem;name:string;username:string;password:string;notes?:string;canEdit:boolean;onUser:(v:string)=>void;onPassword:(v:string)=>void;onNotes?:(v:string)=>void}){
 return <div className="grid min-w-0 grid-cols-2 gap-2.5">
  <label className="grid min-w-0 gap-1 text-sm font-medium">Plataforma<Input value={name} readOnly/></label>
  <label className="grid min-w-0 gap-1 text-sm font-medium">Duración<Input value={`${item.durationMonths||12} meses`} readOnly/></label>
  <h3 className="ma2-stock-band col-span-2 flex items-center gap-2 text-sm font-semibold"><KeyRound className="size-4"/>Datos de la cuenta</h3>
  <label className="grid min-w-0 gap-1 text-sm font-medium">Usuario / correo<Input autoComplete="off" readOnly={!canEdit} value={username} maxLength={250} onChange={e=>onUser(e.target.value)}/></label>
  <label className="grid min-w-0 gap-1 text-sm font-medium">Contraseña<Input type="password" autoComplete="new-password" disabled={!canEdit} value={password} maxLength={500} placeholder="Vacía conserva la actual" onChange={e=>onPassword(e.target.value)}/></label>
  <div className="col-span-2 flex items-center justify-between gap-2 px-1 text-sm"><p className="font-medium">Fecha de compra <span className="block text-xs text-muted-foreground">Monterrey</span></p><strong>{dateLabel(item.acquiredOn)}</strong></div>
  <div className="ma2-stock-provider col-span-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg px-2.5 py-2 text-xs"><span className="flex items-center gap-1.5 font-semibold"><CalendarDays className="size-3.5"/>Vencimiento del proveedor</span><strong>{dateLabel(item.providerExpiresOn)}</strong><span>Registrado</span></div>
  <label className="grid min-w-0 gap-1 text-sm font-medium">Costo de adquisición<Input value={item.cost===null?"Sin capturar":money(item.cost)} readOnly/></label>
  <label className="grid min-w-0 gap-1 text-sm font-medium">Origen<Input value={item.provider||"Sin registrar"} readOnly/></label>
  <label className="grid min-w-0 gap-1 text-sm font-medium">Precio de venta<Input value={money(item.salePrice)} readOnly/></label>
  {onNotes&&<label className="col-span-2 grid gap-1 text-sm font-medium">Notas privadas<textarea className="min-h-20 w-full rounded-lg border bg-background p-2" maxLength={1000} value={notes||""} onChange={e=>onNotes(e.target.value)}/></label>}
 </div>
}
export function PackagePicker({names,index,onChange}:{names:string[];index:number;onChange:(i:number)=>void}){
 return <div className="flex flex-wrap gap-2" aria-label="Elegir acceso">{names.map((n,i)=><Button key={i} size="sm" variant={i===index?"default":"outline"} type="button" aria-pressed={i===index} onClick={()=>onChange(i)}>{n}</Button>)}</div>
}
