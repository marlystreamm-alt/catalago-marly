import { OrderDocumentButton } from "@/components/catalog/order-document-button";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, RefreshCw, Settings } from "lucide-react";
import { stockPlatform, platformFamily } from "@/lib/stock/master-products";
import { StockPlatformMark } from "./stock-platform-mark";
import { copyText } from "@/lib/browser/clipboard";
import { comboCopyCredentials } from "@/lib/stock/combo.functions";
import type { WebOrderRow } from "@/components/customer/web-orders";
import type { CyberDocsOrder } from "@/lib/cyberdocs/types";
import { cyberdocsListOrders, cyberdocsRenewalContacted, cyberdocsUpdateRenewal, cyberdocsUpdateWhatsApp } from "@/lib/cyberdocs/cyberdocs.functions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InventoryFilterMenu } from "./inventory-filter-menu";
import { Input } from "@/components/ui/input";
import { stockAdminList, stockAdminCorrectDeliveryExpiry, stockAdminRenewal, stockAdminReactivate, stockAdminReview, stockAdminVerifyFamily, stockAdminVerifyUnit, stockAdminReleasedSales, stockAdminNoRenewal } from "@/lib/stock/stock.functions";
import { businessToday, expiresAfterMonths } from "@/lib/stock/duration";
import { deliveryDateKey } from "@/lib/stock/delivery-sort";
import { daysRemaining, renewalTone, TONE_CLASSES, DEFAULT_RENEWAL_LIMITS, type RenewalLimits } from "@/lib/stock/traffic-light";
import { getSavedCode } from "@/lib/notify/client";
import type { StockItem } from "@/lib/stock/types";
import { money, phoneNumber, type OpsRecord } from "@/lib/workspace/model";
import { EmptyState, errorText, exportRows } from "./resource-panel";
import { BusinessTools } from "@/components/catalog/business-tools";
import { menusList } from "@/lib/menus/menus.functions";
import type { MenuBusiness } from "@/lib/menus/types";
export function StockInsights({ sales = false, showSummary = true, limits=DEFAULT_RENEWAL_LIMITS, onChanged, scope, comboRecords=[], manualRecords=[], clients=[], onShowClosed, webRows=[] }: { sales?: boolean; showSummary?:boolean; limits?:RenewalLimits; onChanged?:()=>void; scope?:"deliveries"|"review"|"closed"|"vigencias"; comboRecords?:OpsRecord[]; manualRecords?:OpsRecord[]; clients?:OpsRecord[]; onShowClosed?:()=>void; webRows?:WebOrderRow[] }) {
  const [items, setItems] = useState<StockItem[]>([]);
  const [pendingOrderIds,setPendingOrderIds]=useState<Set<string>>(new Set());
  const [completedOrders, setCompletedOrders] = useState<CyberDocsOrder[]>([]);
  const [deliveryOrder, setDeliveryOrder] = useState<"oldest" | "newest">("oldest");
  const orderDeliveryDates = Object.fromEntries(completedOrders.map(order => [order.id, order.finalizedAt || order.deliveredOn || ""]));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [days, setDays] = useState("all");
  const [platform,setPlatform]=useState("");
  const [kind,setKind]=useState("all");
  const [renewing,setRenewing]=useState<StockItem|null>(null);
  const [newDate,setNewDate]=useState("");
  const [reactivating,setReactivating]=useState(false);
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const data = { code: getSavedCode() };
      const [current,orders] = await Promise.all([stockAdminList({ data }),scope==="deliveries"||scope==="vigencias"?cyberdocsListOrders({data}):Promise.resolve([])]);
      setPendingOrderIds(new Set(orders.filter(order=>!["completed","cancelled","rejected"].includes(order.status)).map(order=>order.id)));
      setCompletedOrders(orders.filter(order => order.status === "completed"));
      setItems(sales ? [...current, ...await stockAdminReleasedSales({data})] : current);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      setLoaded(true);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const today = businessToday();
  const ordersByAlias = new Map<string,CyberDocsOrder>();
  const ordersByStock = new Map(completedOrders.filter(order=>order.stockItemId).map(order=>[order.stockItemId!,order]));
  for(const order of completedOrders) for(const alias of [order.id,order.notificationOrderId,order.protectedDeliveryId]) if(alias) ordersByAlias.set(alias,order);
  const trackingItems = items.map(row=>{
    const linkedOrder=ordersByAlias.get(row.relatedOrderId)||ordersByAlias.get(row.protectedDeliveryId)||ordersByStock.get(row.id);
    return linkedOrder?{...row,clientName:row.clientName||linkedOrder.clientName,clientWhatsapp:row.clientWhatsapp||linkedOrder.whatsapp,deliveredOn:linkedOrder.deliveredOn||row.deliveredOn,expiresOn:linkedOrder.expiresOn||null}:row;
  });
  const parents = new Set(trackingItems.map((i) => i.parentStockId));
  const assigned = trackingItems
    .filter(
      (r) =>
        (sales ? (!parents.has(r.id) && r.accountType!=="split_parent" && r.status!=="available") :
          (Boolean(r.clientName || r.deliveredOn || r.relatedOrderId || r.protectedDeliveryId) || (r.status==="expired" && !parents.has(r.id) && r.accountType!=="split_parent") || r.status==="review" || Boolean(r.expiresOn && r.expiresOn<=today))) &&
        `${r.platform} ${stockPlatform(r.platform).label} ${r.clientName} ${r.clientWhatsapp} ${r.username||""} ${r.profileName||""} ${r.provider||""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
  const tone=(r:StockItem)=>r.status==="expired" && !parents.has(r.id) && r.accountType!=="split_parent"?"expired":renewalTone(daysRemaining(r.expiresOn,today),limits);
  const countdownText=(expiresOn:string|null|undefined)=>{const remaining=daysRemaining(expiresOn||null,today);return remaining===null?"Sin vigencia":remaining===0?"Vence hoy":remaining<0?`Vencido hace ${Math.abs(remaining)} días`:`${remaining} días`;};
  const isReview=(r:StockItem)=>r.status==="review"&&tone(r)!=="expired";
  const isClosed=(r:StockItem)=>r.renewalStatus==="Sin suscripción";
  const needsValidation=(r:StockItem)=>!isClosed(r)&&(isReview(r)||tone(r)==="expired");
  const isDelivered=(r:StockItem)=>!isClosed(r)&&!needsValidation(r)&&Boolean(r.deliveredOn||r.clientName)&&r.status!=="available";
  const hasDelivery = (r: StockItem) => Boolean(r.deliveredOn || r.protectedDeliveryId || isDelivered(r));
  const inScope=(r:StockItem)=>scope==="vigencias"?!pendingOrderIds.has(r.relatedOrderId)&&(needsValidation(r)||isDelivered(r)):scope==="review"?needsValidation(r):scope==="closed"?isClosed(r):scope==="deliveries"?!pendingOrderIds.has(r.relatedOrderId)&&hasDelivery(r):true;
  const scoped=assigned.filter(inScope).filter(r=>!scope||(!parents.has(r.id)&&r.accountType!=="split_parent")).filter(r=>(!platform||platformFamily(r.platform)===platform)&&(kind==="all"||r.stockKind===kind));
  const rows = scoped.filter((r) => {
      if (sales) return Boolean(r.deliveredOn);
      if(scope==="vigencias")return days==="all"||(days==="review"?needsValidation(r):tone(r)===days);
      if(scope==="review"||scope==="closed")return days==="all"||tone(r)===days;
      if(days==="review")return isReview(r);
      return (scope==="deliveries" || !isReview(r)) && (days==="all" || tone(r)===days);
    }).sort((a,b)=>sales?(b.deliveredOn||"").localeCompare(a.deliveredOn||""):scope==="review"||scope==="closed"?(b.expiresOn||"").localeCompare(a.expiresOn||""):(a.expiresOn||"9999").localeCompare(b.expiresOn||"9999"));
  const [familyExpiry, setFamilyExpiry] = useState("");
  const [unitExpiries,setUnitExpiries]=useState<Record<string,string>>({});
  const requiresCheck = (row: StockItem) => !sales && (tone(row) === "expired" || isReview(row));
  const checkedRoots = new Set<string>();
  const visibleRows = rows.filter(row => {
    if (!requiresCheck(row) || scope) return true;
    const id = row.parentStockId || row.id;
    if (checkedRoots.has(id)) return false;
    checkedRoots.add(id);
    return true;
  });
  const comboById=new Map(comboRecords.map(record=>[record.id,record]));
  const manualById=new Map(manualRecords.map(record=>[record.id,record]));
  const clientById=new Map(clients.map(record=>[record.id,record]));
  const groupedRows=new Map<string,StockItem[]>();
  for(const row of visibleRows){const id=scope==="vigencias"?(row.parentStockId||row.id):scope==="deliveries"&&row.relatedOrderId&&comboById.has(row.relatedOrderId)?row.relatedOrderId:row.id;const group=groupedRows.get(id)||[];group.push(row);groupedRows.set(id,group);}
  if(scope==="deliveries"&&!query.trim()&&!platform&&kind==="all"&&days==="all")for(const combo of comboRecords)if(!groupedRows.has(combo.id))groupedRows.set(combo.id,[]);
  const representedManual=new Set(trackingItems.filter(row=>inScope(row)&&!parents.has(row.id)&&row.accountType!=="split_parent").flatMap(row=>[row.relatedOrderId,row.protectedDeliveryId]).filter(Boolean));
  const externalAliases = new Set(completedOrders.flatMap(order => [order.id, order.notificationOrderId, order.protectedDeliveryId]).filter(Boolean));
  const representedStock = new Set(trackingItems.filter(row => inScope(row) && !parents.has(row.id) && row.accountType !== "split_parent").map(row => row.id));
  const externalVigenciaOrders=scope==="vigencias"&&kind==="all"?completedOrders.filter(order=>
    ![order.id,order.notificationOrderId,order.protectedDeliveryId].some(alias=>alias&&representedManual.has(alias))&&
    !representedStock.has(order.stockItemId||"")&&
    (!platform||platformFamily(order.serviceName)===platform)&&
    `${order.serviceName} ${order.clientName} ${order.whatsapp} ${order.cyberdocsOrderId}`.toLowerCase().includes(query.trim().toLowerCase())
  ):[];
  const manualRows=scope==="deliveries"&&kind==="all"&&["all","unknown"].includes(days)?manualRecords.filter(record=>!representedManual.has(record.id)&&!externalAliases.has(record.id)&&(!platform||platformFamily(record.data.platform||record.title)===platform)&&`${record.title} ${clientById.get(record.data.clientId)?.title||""} ${clientById.get(record.data.clientId)?.data.whatsapp||""}`.toLowerCase().includes(query.trim().toLowerCase())):[];
  const manualDate=(record:OpsRecord)=>record.data.deliveredOn||record.data.completedAt||(record.data.manualStockId?record.createdAt:record.updatedAt)||record.createdAt;
  const entries: { id: string; group: StockItem[]; date: string; manual?: OpsRecord; external?: CyberDocsOrder; web?: WebOrderRow }[] = [...groupedRows].map(([id,group])=>{const combo=comboById.get(id),row=group[0],record=row?manualById.get(row.relatedOrderId)||manualById.get(row.protectedDeliveryId):undefined;const time=record?.createdAt||orderDeliveryDates[row?.relatedOrderId||""];return {id,group,manual:undefined as OpsRecord|undefined,date:combo?deliveryDateKey(combo.createdAt):deliveryDateKey(row?.deliveredOn||time,time)}});
  for(const manual of manualRows)entries.push({id:manual.id,group:[],manual,date:deliveryDateKey(manualDate(manual))});
  if (scope === "deliveries") {
    if (kind === "all") for (const order of completedOrders) {
      if ([order.id,order.notificationOrderId,order.protectedDeliveryId].some(alias=>alias&&representedManual.has(alias)) ||
          (order.stockItemId && representedStock.has(order.stockItemId))) continue;
      if (platform && platformFamily(order.serviceName) !== platform) continue;
      if (days !== "all" && renewalTone(daysRemaining(order.expiresOn, today), limits) !== days) continue;
      if (!`${order.serviceName} ${order.clientName} ${order.whatsapp} ${order.cyberdocsOrderId}`.toLowerCase().includes(query.trim().toLowerCase())) continue;
      entries.push({ id: order.id, group: [], external: order, date: deliveryDateKey(order.deliveredOn || order.finalizedAt || order.createdAt, order.finalizedAt || undefined) });
    }
    for (const web of webRows) {
      if (representedManual.has(web.id) || externalAliases.has(web.id) || kind !== "all" ||
          (platform && platformFamily(web.platform || "") !== platform) ||
          (days !== "all" && renewalTone(daysRemaining(web.expiresOn ?? null, today), limits) !== days) ||
          !web.search.toLowerCase().includes(query.trim().toLowerCase())) continue;
      entries.push({ id: web.id, group: [], web, date: deliveryDateKey(web.createdAt) });
    }
    entries.sort((a, b) => {
      const missingDate = Number(a.date.startsWith("9999")) - Number(b.date.startsWith("9999"));
      return missingDate || (deliveryOrder === "oldest" ? 1 : -1) * a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
    });
  }
  if(scope==="vigencias"){
    for(const order of externalVigenciaOrders){
      if(days==="review")continue;
      if(days!=="all"&&(days==="unknown"?Boolean(order.expiresOn):renewalTone(daysRemaining(order.expiresOn,today),limits)!==days))continue;
      entries.push({id:order.id,group:[],external:order,date:order.expiresOn||"9999-12-31"});
    }
    entries.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  }
  const verifyFamily = async (root: StockItem, family: StockItem[], active: boolean) => {
    if (active && familyExpiry <= today) return toast.error("Elige una fecha de vigencia futura.");
    if (!window.confirm(active
      ? "¿Confirmas que funciona y retiraste los accesos anteriores? Las unidades quedarán disponibles."
      : "¿Marcar como sin suscripción la cuenta y todos sus perfiles?")) return;
    setBusy(true);
    try {
      await stockAdminVerifyFamily({data:{code:getSavedCode(),root:root.id,
        members:family.map(row=>({id:row.id,version:row.updatedAt})),
        active,expiresOn:active?familyExpiry:undefined}});
      setFamilyExpiry("");
      await load();
      onChanged?.();
      toast.success(active?"Acceso verificado · Stock disponible":"Cuenta y perfiles sin suscripción");
    } catch (error) { toast.error(errorText(error)); }
    finally { setBusy(false); }
  };
  const verifyUnit=async(item:StockItem,active:boolean)=>{
    const expiresOn=unitExpiries[item.id]||"";
    if(active&&expiresOn<=today)return toast.error("Indica la vigencia real futura.");
    if(!confirm(active?"¿Confirmas que funciona y que retiraste el acceso anterior de esta unidad?":"¿Confirmas que esta unidad ya no tiene suscripción?"))return;
    setBusy(true);
    try{await stockAdminVerifyUnit({data:{code:getSavedCode(),id:item.id,version:item.updatedAt,active,expiresOn:active?expiresOn:undefined}});setUnitExpiries(current=>({...current,[item.id]:""}));await load();onChanged?.();toast.success(active?"Cuenta disponible":"Baja confirmada");}
    catch(e){toast.error(errorText(e));}finally{setBusy(false);}
  };
  const markNoRenewal=async(item:StockItem)=>{setBusy(true);try{const result=await stockAdminNoRenewal({data:{code:getSavedCode(),id:item.id,version:item.updatedAt}});await load();onChanged?.();toast.success(result.released?"No renovó · perfil liberado; venta guardada en historial":"No renovó · falta verificar la vigencia del proveedor");}catch(e){toast.error(errorText(e));}finally{setBusy(false);}};
  const saveRenewal=async(r:StockItem,date?:string)=>{
    setBusy(true);
    try{
      const linkedOrder=ordersByAlias.get(r.relatedOrderId)||ordersByAlias.get(r.protectedDeliveryId)||ordersByStock.get(r.id);
      if(reactivating&&date) await stockAdminReactivate({data:{code:getSavedCode(),id:r.id,version:r.updatedAt,expiresOn:date}});
      else if(linkedOrder&&date) await cyberdocsUpdateRenewal({data:{code:getSavedCode(),orderId:linkedOrder.id,deliveredOn:linkedOrder.deliveredOn||r.deliveredOn||"",expiresOn:date,warningDays:linkedOrder.renewalWarningDays||3}});
      else {
        await stockAdminRenewal({data:{code:getSavedCode(),id:r.id,version:r.updatedAt,expiresOn:date}});
        if(linkedOrder) await cyberdocsRenewalContacted({data:{code:getSavedCode(),orderId:linkedOrder.id}});
      }
      setRenewing(null);setReactivating(false);await load();onChanged?.();toast.success(reactivating?"Cuenta reactivada":date?"Renovación guardada":"Marcado como avisado");
    } catch(e){toast.error(errorText(e));}finally{setBusy(false);}
  };
  async function correctDeliveryExpiry(row: StockItem, expiresOn: string) {
    setBusy(true);
    try {
      const linkedOrder=ordersByAlias.get(row.relatedOrderId)||ordersByAlias.get(row.protectedDeliveryId)||ordersByStock.get(row.id);
      if(linkedOrder) await cyberdocsUpdateRenewal({data:{code:getSavedCode(),orderId:linkedOrder.id,deliveredOn:linkedOrder.deliveredOn||row.deliveredOn||"",expiresOn,warningDays:linkedOrder.renewalWarningDays||3}});
      else await stockAdminCorrectDeliveryExpiry({ data: { code: getSavedCode(), id: row.id, version: row.updatedAt, expiresOn } });
      await load();
      onChanged?.();
      toast.success("Vigencia corregida");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  const review=async(r:StockItem,action:"nonrenewal"|"release"|"expire")=>{
    let expiresOn: string|undefined;
    if(action==="release"){
      if(!confirm("¿Confirmas que la cuenta funciona y retiraste el acceso del cliente anterior en la plataforma?"))return;
      expiresOn=window.prompt("Fecha real de vigencia (AAAA-MM-DD):",r.expiresOn||"")||undefined;
      if(!expiresOn)return;
    }
    if(action==="expire"&&!confirm("¿Marcar como vencida?"))return;
    setBusy(true);
    try{const result=await stockAdminReview({data:{code:getSavedCode(),id:r.id,version:r.updatedAt,action,expiresOn}});await load();onChanged?.();setDays(scope?"all":result.status==="review"?"review":result.status==="expired"?"expired":"all");toast.success(result.status==="available"?"Cuenta liberada":"Enviada a Validar cuenta");}
    catch(e){toast.error(errorText(e));}finally{setBusy(false);}
  };
  return (
    <div className="space-y-4">
      {scope==="closed"&&<h2 className="text-sm font-semibold">Historial de bajas</h2>}
      <div className="flex items-center gap-1.5">
        <Input className="h-10 min-w-0 flex-1" aria-label="Buscar ventas o vencimientos" value={query}
          onChange={(event) => setQuery(event.target.value)} placeholder="Buscar…" />
        {!sales&&<InventoryFilterMenu count={Number(Boolean(platform))+Number(kind!=="all")+Number(days!=="all")} onClear={()=>{setPlatform("");setKind("all");setDays("all");}}>
          {scope&&<>
            <label className="grid gap-1.5 text-xs font-medium"><span>Plataforma</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">Todas</option>{[...new Set([...assigned.filter(inScope).map(r=>platformFamily(r.platform)),...(scope==="deliveries"?manualRecords.map(r=>platformFamily(r.data.platform||r.title)):[]),...(scope==="vigencias"?externalVigenciaOrders.map(order=>platformFamily(order.serviceName)):[])])].sort((a,b)=>a.localeCompare(b,"es")).map(name=><option key={name}>{name}</option>)}</select></label>
            <label className="grid gap-1.5 text-xs font-medium"><span>Tipo de cuenta</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">Todos</option><option value="complete">Completas</option><option value="profile">Perfiles</option></select></label>
          </>}
          <label className="grid gap-1.5 text-xs font-medium"><span>Vigencia</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={days} onChange={e=>setDays(e.target.value)}>{[["all","Todos"],...(!scope||scope==="vigencias"||scope==="deliveries"?[["review","Validar cuenta"]]:[]),["expired","⚫ Vencidos"],["red",`🔴 0–${limits.red} días`],["yellow",`🟡 ${limits.red+1}–${limits.yellow} días`],["green",`🟢 ${limits.yellow+1}+ días`],["unknown","Sin fecha"]].map(([v,l])=>{const stockCount=v==="review"?scoped.filter(scope==="vigencias"?needsValidation:isReview).length:scoped.filter(r=>(scope==="vigencias"||scope==="review"||scope==="closed"||!isReview(r))&&(v==="all"||tone(r)===v)).length;const orderCount=scope==="vigencias"&&kind==="all"?externalVigenciaOrders.filter(order=>v==="all"||v==="review"?v==="all":v==="unknown"?!order.expiresOn:renewalTone(daysRemaining(order.expiresOn,today),limits)===v).length:0;return <option key={v} value={v}>{l} ({stockCount+orderCount})</option>})}</select></label>
          {scope === "deliveries" && <label className="grid gap-1.5 text-xs font-medium"><span>Ordenar por fecha</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={deliveryOrder} onChange={event => setDeliveryOrder(event.target.value === "newest" ? "newest" : "oldest")}><option value="newest">Más recientes</option><option value="oldest">Más antiguas</option></select></label>}
        </InventoryFilterMenu>}
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label="Opciones de inventario" title="Opciones de inventario"><Settings className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-52 rounded-xl">
        <DropdownMenuItem disabled={busy} onSelect={()=>void load()}><RefreshCw/>Actualizar</DropdownMenuItem>
        {onShowClosed&&scope!=="closed"&&<DropdownMenuItem onSelect={onShowClosed}>Historial de bajas</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() =>
            exportRows(
              rows.map((r) => ({
                Plataforma: stockPlatform(r.platform).label,
                Cliente: r.clientName,
                Entrega: r.deliveredOn,
                Vence: r.expiresOn,
                Precio: r.salePrice,
                Costo: r.parentStockId ? "Costo compartido" : r.cost,
                Avisado: r.renewalNotifiedAt,
              })),
              sales ? "ventas" : "vencimientos",
            )
          }
        ><Download />Exportar CSV</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
      </div>
      {error ? <div className="seller-error">{error}</div> : null}
      {!sales&&scope&&!busy&&<p className="px-1 text-sm text-muted-foreground" role="status"><strong className="text-foreground">{scope==="deliveries"||scope==="vigencias"?entries.length:rows.length}</strong> {scope==="vigencias"?"servicios · "+scoped.filter(needsValidation).length+" cuentas por validar":scope==="review"?"pendientes de validar":scope==="closed"?"bajas confirmadas":"entregas"}</p>}
      {sales && showSummary ? (
        <div className="seller-grid">
          <article className="seller-card">
            <p>Ventas registradas</p>
            <strong className="text-3xl">{rows.length}</strong>
          </article>
          <article className="seller-card">
            <p>Ingresos registrados</p>
            <strong className="text-3xl">{money(rows.reduce((s, r) => s + r.salePrice, 0))}</strong>
            <p className="text-xs text-muted-foreground">
              {rows.filter((r) => !r.salePrice).length} ventas sin precio.
            </p>
          </article>
          <article className="seller-card"><p>Ganancia estimada</p><strong className="text-3xl">{money(rows.filter(r=>r.cost>0&&r.salePrice>0&&!r.parentStockId).reduce((n,r)=>n+r.salePrice-r.cost,0))}</strong><p className="text-xs text-muted-foreground">Solo ventas con costo individual registrado; no incluye gastos.</p></article>
        </div>
      ) : null}
      {!loaded ? (
        <p role="status">Cargando registros…</p>
      ) : !entries.length ? (
        <EmptyState
          icon={sales ? "🧾" : "🎉"}
          title={sales ? "Sin ventas para esta búsqueda" : scope==="review"?"No hay cuentas pendientes de validar":scope==="closed"?"No hay bajas confirmadas":"No hay entregas para esta búsqueda"}
          description="Cambia el filtro para consultar otros registros."
        />
      ) : (
        <div className="seller-record-grid items-start">
          {entries.map(({id,group,manual,external,web,date}) => {
          if (web) { const webTone=renewalTone(daysRemaining(web.expiresOn??null,today),limits); return <div key={id} className="space-y-1"><span className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${TONE_CLASSES[webTone]}`}>{countdownText(web.expiresOn)}</span>{web.content}</div>; }
          if (external) { const daysLeft=daysRemaining(external.expiresOn,today); const externalTone=renewalTone(daysLeft,limits); const whatsapp=external.whatsapp; const message=`Hola ${external.clientName||""}, tu servicio de ${external.serviceName} vence el ${external.expiresOn||"día indicado"}. ¿Deseas renovar?`; return <details key={id} className="seller-disclosure">
            <summary>
              <StockPlatformMark name={external.serviceName} />
              {!whatsapp&&<span aria-label="Falta WhatsApp" title="Falta WhatsApp" className="size-2.5 shrink-0 rounded-full bg-amber-400" />}
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">{external.serviceName}</strong>
                <small className="block text-muted-foreground">{external.clientName || "Cliente"} · {external.sourceLabel || "Pedido"}</small>
            {whatsapp&&<small className="block text-muted-foreground">WhatsApp: {whatsapp}</small>}
            {scope==="deliveries"&&<span className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${TONE_CLASSES[externalTone]}`}>{countdownText(external.expiresOn)}</span>}
                <small className="block text-muted-foreground">Entrega: {date.slice(0,10).split("-").reverse().join("/")}</small>
              </span>
              {external.protectedDeliveryId && <OrderDocumentButton id={external.protectedDeliveryId} compact />}
            </summary>
            <div className="seller-disclosure-body space-y-2">Pedido {external.cyberdocsOrderId}{external.expiresOn&&<p>Vigencia: {external.expiresOn.split("-").reverse().join("/")}</p>}{external.finalNotes && <p className="whitespace-pre-wrap">{external.finalNotes}</p>}
              {whatsapp&&<Button asChild size="sm"><a href={`https://wa.me/${phoneNumber(whatsapp)}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp · avisar renovación</a></Button>}
              {(scope==="deliveries"||scope==="vigencias")&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{const value=window.prompt("Fecha de vencimiento (AAAA-MM-DD)",external.expiresOn||"");if(value===null)return;if(value&&!/^\d{4}-\d{2}-\d{2}$/.test(value))return toast.error("Escribe la fecha en formato AAAA-MM-DD");setBusy(true);void cyberdocsUpdateRenewal({data:{code:getSavedCode(),orderId:external.id,deliveredOn:external.deliveredOn||"",expiresOn:value,warningDays:external.renewalWarningDays||3}}).then(async()=>{await load();onChanged?.();toast.success("Vigencia actualizada");}).catch(e=>toast.error(errorText(e))).finally(()=>setBusy(false));}}>✏️ Editar vigencia</Button>}
              {(scope==="deliveries"||scope==="vigencias")&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{const value=window.prompt("WhatsApp del cliente",whatsapp);if(value===null)return;setBusy(true);void cyberdocsUpdateWhatsApp({data:{code:getSavedCode(),orderId:external.id,whatsapp:value}}).then(async()=>{await load();onChanged?.();toast.success("WhatsApp actualizado");}).catch(e=>toast.error(errorText(e))).finally(()=>setBusy(false));}}>Editar WhatsApp</Button>}
              {scope==="deliveries"&&whatsapp&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{setBusy(true);void cyberdocsRenewalContacted({data:{code:getSavedCode(),orderId:external.id}}).then(async()=>{await load();onChanged?.();toast.success("Aviso registrado");}).catch(e=>toast.error(errorText(e))).finally(()=>setBusy(false));}}>Marcar avisado</Button>}
              
            </div>
          </details>; }
          if(manual){const client=clientById.get(manual.data.clientId);const label=stockPlatform(manual.data.platform||manual.title).label;const expiry=typeof manual.data.expiresOn==="string"?manual.data.expiresOn:"";const expiryTone=renewalTone(daysRemaining(expiry||null,today),limits);return <details key={id} className="seller-disclosure"><summary>{(manual.data.orderDocumentId || !manual.data.deliveryUrl) && <OrderDocumentButton id={manual.data.orderDocumentId || id} compact />}<StockPlatformMark name={label}/>{!client?.data.whatsapp&&<span aria-label="Falta WhatsApp" title="Falta WhatsApp" className="size-2.5 shrink-0 rounded-full bg-amber-400" />}<span className="min-w-0 flex-1"><strong className="block text-sm">{manual.title}</strong><small className="block text-muted-foreground">{client?.title||"Cliente"} · Manual</small><span className={`mt-1 inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${TONE_CLASSES[expiryTone]}`}>{countdownText(expiry)}</span><small className="block text-muted-foreground">Entrega: {date.startsWith("9999")?"Sin fecha":date.slice(0,10).split("-").reverse().join("/")}{date.includes(" ")?` · ${date.slice(11,16)}`:""}</small></span></summary><div className="seller-disclosure-body space-y-2">{expiry&&<p>Vigencia: {expiry.split("-").reverse().join("/")}</p>}{manual.data.reply&&manual.data.reply!=="Entrega manual"&&<Button size="sm" variant="outline" onClick={async()=>{try{await copyText(manual.data.reply);toast.success("Entrega copiada");}catch(e){toast.error(errorText(e));}}}>Copiar entrega</Button>}{manual.data.deliveryUrl&&<Button size="sm" variant="outline" onClick={async()=>{try{await copyText(manual.data.deliveryUrl);toast.success("Enlace copiado");}catch(e){toast.error(errorText(e));}}}>Copiar enlace de entrega</Button>}{!manual.data.reply&&!manual.data.deliveryUrl&&<p className="text-xs text-muted-foreground">Sin información de entrega guardada.</p>}</div></details>;}
          const combo=scope==="deliveries"?comboById.get(id):undefined;
          const units=(scope==="vigencias"?[trackingItems.find(item=>item.id===id)||group[0]]:group).map((r) => {
            const linkedOrder=ordersByAlias.get(r.relatedOrderId)||ordersByAlias.get(r.protectedDeliveryId)||ordersByStock.get(r.id);
            const root = trackingItems.find(item=>item.id===(r.parentStockId||r.id));
            const profiles = root ? items.filter(item=>item.parentStockId===root.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id)) : [];
            const checking = (scope==="vigencias"||requiresCheck(r)) && Boolean(root);
            const family = root ? [root,...profiles] : [];
            const withoutSubscription = checking && family.every(item=>item.renewalStatus==="Sin suscripción");
            const panel = root?.panelUrl?.trim();
            const panelLink = panel && /^https?:\/\//i.test(panel) ? panel : null;
            const clientWhatsapp = r.clientWhatsapp || linkedOrder?.whatsapp || root?.clientWhatsapp || "";
            const delta = daysRemaining(scope==="vigencias"&&profiles.length?(group[0]?.expiresOn||null):r.expiresOn, today);
            const color = scope==="vigencias"&&profiles.length ? tone(group[0]||r) : tone(r);
            const { label } = stockPlatform(r.platform);
            return <details className="seller-disclosure" key={r.id}>
              <summary>
                <StockPlatformMark name={label} />
                {scope==="deliveries"&&!clientWhatsapp&&<span aria-label="Falta WhatsApp" title="Falta WhatsApp" className="size-2.5 shrink-0 rounded-full bg-amber-400" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{checking && profiles.length ? `${profiles.length} perfiles vinculados` : `${r.clientName || "Sin cliente"} · ${r.stockKind === "profile" ? "Perfil" : "Completa"}`}</span>
                  {!sales&&scope==="deliveries"&&<span className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${TONE_CLASSES[color]}`}>{countdownText(r.expiresOn)}</span>}{!sales&&scope!=="deliveries"&&<span className="block text-xs text-muted-foreground">{r.expiresOn?`Vence: ${r.expiresOn.split("-").reverse().join("/")}`:"Sin fecha de vigencia"}</span>}
                  {scope==="deliveries"&&<span className="block text-xs text-muted-foreground">Entrega: {r.deliveredOn?r.deliveredOn.split("-").reverse().join("/"):"Sin fecha"}</span>}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1"><span className={`rounded-full border px-2 py-1 text-xs font-bold ${TONE_CLASSES[isClosed(r)||withoutSubscription?"expired":color]}`}>{isClosed(r)||withoutSubscription?"Sin suscripción":color === "expired" ? "Vencido" : delta === null ? "Sin fecha" : delta === 0 ? "Vence hoy" : `${delta} día${delta === 1 ? "" : "s"}`}</span>{(scope==="review"||scope==="vigencias"&&(profiles.length?group.some(needsValidation):needsValidation(r)))&&<span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">Por validar</span>}</span>
                {scope==="deliveries" && (r.protectedDeliveryId || r.relatedOrderId && manualById.has(r.relatedOrderId)) &&
                  <OrderDocumentButton id={r.protectedDeliveryId || r.relatedOrderId} compact />}
              </summary>
              <div className="seller-disclosure-body">
              {scope === "deliveries" && <div className="seller-actions">
                <Button type="button" size="sm" variant="outline" disabled={busy}
                  onClick={() => {
                    const date = window.prompt("Vencimiento del cliente (AAAA-MM-DD)", r.expiresOn || "");
                    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) void correctDeliveryExpiry(r, date);
                    else if (date) toast.error("Escribe la fecha en formato AAAA-MM-DD");
                  }}>✏️ Editar entrega</Button>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={async()=>{try{const linkedRequest=manualById.get(r.relatedOrderId)||manualById.get(r.protectedDeliveryId);const linkedClientId=linkedRequest?.data.clientId;const clientPhone=phoneNumber(clientWhatsapp);const client=clientById.get(String(linkedClientId||""))||(clientPhone?clients.find(candidate=>phoneNumber(candidate.data.whatsapp||"")===clientPhone):undefined);const resellerComplete=client?.priceTier==="reseller"&&r.stockKind!=="profile"&&r.accountType!=="split_parent"&&!r.parentStockId;await copyText([r.platform,r.profileName ? "Perfil: "+r.profileName : "",root?.username ? "Correo o usuario: "+root.username : "",root?.password ? "Contraseña: "+root.password : "",r.profilePin ? "Perfil / PIN: "+r.profilePin : "",...(resellerComplete?[root?.panelUrl ? "Link del panel: "+root.panelUrl : "",root?.panelUsername ? "Usuario del panel: "+root.panelUsername : "",root?.panelPassword ? "Contraseña del panel: "+root.panelPassword : ""]:[])].filter(Boolean).join("\n"));toast.success("Credenciales copiadas");}catch(e){toast.error(errorText(e));}}}>Copiar credenciales</Button>
              </div>}
              {linkedOrder&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{const value=window.prompt("WhatsApp del cliente",r.clientWhatsapp||linkedOrder.whatsapp);if(value===null)return;setBusy(true);void cyberdocsUpdateWhatsApp({data:{code:getSavedCode(),orderId:linkedOrder.id,whatsapp:value}}).then(async()=>{await load();onChanged?.();toast.success("WhatsApp actualizado");}).catch(e=>toast.error(errorText(e))).finally(()=>setBusy(false));}}>Editar WhatsApp</Button>}
              <p className="text-xs text-muted-foreground">
                {sales ? `Entrega: ${r.deliveredOn} · ${money(r.salePrice)}` : `Vencimiento del cliente / base: ${r.expiresOn || "Sin asignar"}`}
              </p>
              {!sales&&<p className={`text-xs ${(r.providerExpiresOn||"9999")<today?"text-red-600 font-semibold":"text-muted-foreground"}`}>Vencimiento del proveedor: {r.providerExpiresOn||"Sin fecha registrada"}</p>}
              {!sales&&r.renewalNotifiedAt&&<p className="mt-1 text-xs text-muted-foreground">✓ Avisado el {r.renewalNotifiedAt.slice(0,10)}</p>}

              {(checking || scope==="deliveries") && root && <div className="mt-3 space-y-3">
                <details className="rounded-xl border p-3">
                  <summary className="cursor-pointer font-semibold">Datos de entrega, acceso y perfiles</summary>
                  {scope==="deliveries"&&<p className="mt-2 text-xs text-muted-foreground">Entrega {r.deliveredOn||"Sin fecha"} · {money(r.salePrice)}</p>}
                  <dl className="mt-2 space-y-1 break-all text-sm">
                    {([["Correo o usuario",root.username],["Contraseña",root.password],["Perfil / PIN",profiles.length?"":root.profilePin],
                      ["Link del panel",root.panelUrl],["Usuario del panel",root.panelUsername],["Contraseña del panel",root.panelPassword],
                      ["Proveedor",root.provider],["Notas",root.notes]] as const).filter(([,value])=>value).map(([name,value])=>
                        <div key={name}><dt className="inline font-semibold">{name} </dt><dd className="inline">{value}</dd></div>)}
                  </dl>
                  {panelLink && <Button asChild size="sm" variant="outline" className="mt-2"><a href={panelLink}
                    target="_blank" rel="noopener noreferrer">Abrir panel</a></Button>}
                  {profiles.length>0 && <ul className="mt-3 divide-y">
                    {profiles.map((profile,index)=><li key={profile.id} className="py-2 text-sm">
                      <b>{profile.profileName||`Perfil ${index+1}`}</b> · {profile.clientName || "Sin cliente"} · {profile.expiresOn || "Sin fecha"} · {profile.status}
                      {profile.profilePin && <p>Perfil / PIN: {profile.profilePin}</p>}
                      {profile.clientWhatsapp&&<p>WhatsApp: {profile.clientWhatsapp}</p>}
                      <p className={(profile.providerExpiresOn||root.providerExpiresOn||"9999")<today?"text-red-600 font-semibold":"text-muted-foreground"}>Proveedor: {profile.providerExpiresOn||root.providerExpiresOn||"Sin fecha"} · Cliente: {profile.expiresOn||"Sin fecha"}</p>
                      {(scope==="deliveries"||scope==="vigencias")&&<div className="mt-2 flex flex-wrap items-center gap-2">
                        {(profile.status==="expired"||profile.status==="review")&&<><Input className="w-40" aria-label={`Vigencia perfil ${index+1}`} type="date" value={unitExpiries[profile.id]||profile.providerExpiresOn||root.providerExpiresOn||""} onChange={e=>setUnitExpiries(current=>({...current,[profile.id]:e.target.value}))}/><Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy||!(unitExpiries[profile.id]||profile.providerExpiresOn)} onClick={()=>void verifyUnit(profile,true)}>Funciona · Liberar</Button></>}
                        {!isClosed(profile)&&["assigned","expiring","expired","review"].includes(profile.status)&&<Button size="sm" variant="destructive" disabled={busy} onClick={()=>void markNoRenewal(profile)}>Sin suscripción</Button>}
                      </div>}
                    </li>)}
                  </ul>}
                </details>
                {(!profiles.length || r.id!==root.id) && <div className="seller-actions">
                  {!(scope==="vigencias"&&profiles.length)&&<><label className="seller-field"><span>Vigencia verificada</span><Input type="date"
                    value={scope?unitExpiries[r.id]||"":familyExpiry} onChange={e=>scope?setUnitExpiries(current=>({...current,[r.id]:e.target.value})):setFamilyExpiry(e.target.value)} /></label>
                  <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy||!(scope?unitExpiries[r.id]:familyExpiry)} onClick={()=>void (scope?verifyUnit(r,true):verifyFamily(root,family,true))}>Funciona · Liberar</Button></>}
                  {!withoutSubscription && <Button size="sm" variant="destructive" disabled={busy}
                    onClick={()=>void (scope&&(scope!=="vigencias"||!profiles.length)?markNoRenewal(r):verifyFamily(root,family,false))}>Sin suscripción</Button>}
                </div>}
              </div>}
              {(sales || clientWhatsapp) && (!checking || Boolean(r.clientName || r.deliveredOn)) && <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">{sales?"Contacto":"Opciones de renovación"}</summary>
              <div className="seller-actions mt-2">
                {clientWhatsapp && !isReview(r) ? (
                  <Button asChild size="sm">
                    <a
                      href={`https://wa.me/${phoneNumber(clientWhatsapp)}?text=${encodeURIComponent(`Hola ${r.clientName}, tu servicio de ${r.platform} vence el ${r.expiresOn || "día indicado"}. ¿Deseas renovar?`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp
                    </a>
                  </Button>
                ) : null}
                {!sales && Boolean(r.clientName || r.deliveredOn) && r.status!=="available" && r.status!=="review" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void saveRenewal(r)}
                  >
                    Marcar avisado
                  </Button>
                ) : null}
                {!sales&&Boolean(r.clientName || r.deliveredOn)&&["assigned","expired","expiring"].includes(r.status)&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setReactivating(false);setRenewing(r);setNewDate(expiresAfterMonths(r.expiresOn&&r.expiresOn>today?r.expiresOn:today,r.durationMonths||1));}}>Renovar</Button>}
                {!checking&&!sales&&Boolean(r.clientName||r.deliveredOn)&&["assigned","expired","expiring"].includes(r.status)&&<Button size="sm" variant="destructive" disabled={busy} onClick={()=>void markNoRenewal(r)}>Sin suscripción</Button>}
                {!checking&&!sales&&r.status==="review"&&<>{isReview(r)&&<Button size="sm" disabled={busy} onClick={()=>void review(r,"release")}>Funciona · Liberar</Button>}<Button size="sm" variant="outline" disabled={busy} onClick={()=>void review(r,"expire")}>Caducada</Button></>}
                {!checking&&!sales&&!r.clientName&&!r.deliveredOn&&!r.relatedOrderId&&!r.protectedDeliveryId&&!parents.has(r.id)&&r.accountType!=="split_parent"&&["available","expired"].includes(r.status)&&(r.status==="expired"||Boolean(r.expiresOn&&r.expiresOn<=today))&&<Button size="sm" disabled={busy} onClick={()=>{setReactivating(true);setRenewing(r);setNewDate(expiresAfterMonths(today,r.durationMonths||1));}}>Verifiqué acceso · Reactivar</Button>}
              </div></details>}
              {renewing?.id===r.id&&<form className="mt-3 space-y-2 rounded-xl border p-3" onSubmit={e=>{e.preventDefault();void saveRenewal(r,newDate);}}><label className="seller-field"><span>Nueva fecha de vencimiento</span><Input required type="date" value={newDate} onChange={e=>setNewDate(e.target.value)}/></label><div className="seller-actions"><Button size="sm" disabled={busy}>Confirmar renovación</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setRenewing(null)}>Cancelar</Button></div></form>}
              </div>
            </details>;
          });
          return combo?<details key={id} className="seller-disclosure"><summary><span className="min-w-0 flex-1"><strong className="block text-sm">{combo.title}</strong><small className="block text-muted-foreground">{group.length?`${group[0].clientName||"Cliente"} · Combo · ${group.length} cuentas vigentes`:"Combo · Historial"}</small><small className="block text-muted-foreground">Entrega: {date.slice(0,10).split("-").reverse().join("/")}</small></span></summary><div className="seller-disclosure-body space-y-2"><p className="text-xs text-muted-foreground">{combo.data.message}</p><Button size="sm" variant="outline" onClick={async()=>{try{await copyText(await comboCopyCredentials({data:{code:getSavedCode(),id:combo.id}}));toast.success("Credenciales copiadas");}catch(e){toast.error(errorText(e));}}}>Copiar credenciales del combo</Button>{combo.data.reply&&<Button size="sm" variant="outline" onClick={()=>void copyText(combo.data.reply)}>Copiar entrega</Button>}{units}</div></details>:units[0];
          })}
        </div>
      )}
    </div>
  );
}
export function HelpersPanel({ records }: { records: OpsRecord[] }) {
  const [businesses, setBusinesses] = useState<MenuBusiness[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const load = async () => {
    setBusy(true);
    try {
      setBusinesses(await menusList({ data: { code: getSavedCode() } }));
      setError("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const business = businesses.find((b) => b.id === selected);
  const clients = records
    .filter((record) => record.module === "clients" && record.status === "active")
    .map(({ id, title, clientReference }) => ({ id, title, reference: clientReference }))
    .sort((a, b) => a.title.localeCompare(b.title, "es-MX"));
  return (
    <div className="space-y-4">
      <div className="seller-card space-y-3">
        <h3 className="font-bold">Equipo de cada catálogo</h3>
        <p className="text-sm text-muted-foreground">
          Selecciona el negocio donde trabajará el ayudante. Puedes crearle un usuario o elegir a un cliente existente.
        </p>
        <select
          aria-label="Seleccionar negocio del equipo"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Elegir negocio</option>
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {busy ? <p role="status">Cargando negocios…</p> : null}
        {error ? (
          <div role="alert">
            <p>{error}</p>
            <Button onClick={() => void load()}>Reintentar</Button>
          </div>
        ) : null}
      </div>
      {business ? (
        <BusinessTools
          key={business.id}
          code={getSavedCode()}
          business={business}
          section="administradores"
          clients={clients}
          onBusinessChange={(next) =>
            setBusinesses((all) => all.map((b) => (b.id === next.id ? next : b)))
          }
        />
      ) : null}
    </div>
  );
}
export function BusinessAssistant({ records }: { records: OpsRecord[] }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const ask = async (q: string) => {
    setQuestion(q);
    setBusy(true);
    try {
      const stock = await stockAdminList({ data: { code: getSavedCode() } });
      const parents = new Set(stock.map((i) => i.parentStockId));
      const units = stock.filter((i) => !parents.has(i.id));
      const normalized = q.toLowerCase();
      if (/ganancia|venta|vendid/.test(normalized)) {
        const sales = units.filter((i) => i.deliveredOn && i.status !== "available");
        const eligible = sales.filter((i) => i.cost > 0 && i.salePrice > 0 && !i.parentStockId);
        setAnswer(
          `Hay ${sales.length} entregas registradas. Ingresos con precio capturado: ${money(sales.reduce((s, r) => s + r.salePrice, 0))}. Margen estimado: ${money(eligible.reduce((s, r) => s + r.salePrice - r.cost, 0))} en ${eligible.length} ventas con costo individual válido. No incluye gastos ni ventas eliminadas.`,
        );
      } else if (/pendiente|duda|reporte/.test(normalized)) {
        const pending = records.filter(
          (r) =>
            ["reports", "questions", "requests"].includes(r.module) &&
            ["pending", "in_progress"].includes(r.status),
        );
        setAnswer(
          pending.length
            ? pending
                .map(
                  (r) =>
                    `• ${r.title} (${r.module === "reports" ? "reporte" : r.module === "questions" ? "consulta" : "pedido"})`,
                )
                .join("\n")
            : "No hay consultas, reportes ni encargos pendientes en el panel.",
        );
      } else {
        const matches = units.filter(
          (i) =>
            `${i.platform} ${i.status}`.toLowerCase().includes(normalized) ||
            /stock|disponible|vencer/.test(normalized),
        );
        const available = matches.filter(
          (i) =>
            i.status === "available" &&
            (!i.expiresOn || i.expiresOn >= new Date().toISOString().slice(0, 10)),
        );
        const platforms = [...new Set(matches.map((i) => i.platform))];
        setAnswer(
          platforms.length
            ? platforms
                .map(
                  (p) => `• ${p}: ${available.filter((i) => i.platform === p).length} disponibles`,
                )
                .join("\n")
            : "No encontré esa plataforma. Prueba con su nombre, «stock», «ganancias» o «pendientes».",
        );
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="seller-card space-y-4">
      <h3 className="font-bold">Consulta rápida de tu negocio</h3>
      <p className="text-sm text-muted-foreground">
        Este asistente consulta tus registros mediante búsquedas y cálculos. La conversación con IA
        generativa requiere conectar un proveedor de IA.
      </p>
      <div className="seller-tabs">
        {["Stock disponible", "Ganancias y ventas", "Pendientes"].map((q) => (
          <button key={q} disabled={busy} onClick={() => void ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <Input
          required
          value={question}
          maxLength={150}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Stock, plataforma, ganancias o pendientes"
        />
        <Button disabled={busy}>{busy ? "Consultando…" : "Consultar"}</Button>
      </form>
      {answer ? (
        <div className="rounded-xl bg-muted/40 p-4 text-sm whitespace-pre-wrap" role="status">
          {answer}
        </div>
      ) : null}
    </div>
  );
}
export function GamesPanel({ memory = false }: { memory?: boolean }) {
  const [cells, setCells] = useState<string[]>(Array(9).fill(""));
  const [turn, setTurn] = useState("✕");
  const [cards, setCards] = useState(() =>
    ["🍿", "🎬", "🎵", "🎮", "🍿", "🎬", "🎵", "🎮"].sort(() => Math.random() - 0.5),
  );
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [locked, setLocked] = useState(false);
  const winner = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ]
    .map((line) => line.map((i) => cells[i]))
    .find((line) => line[0] && line.every((v) => v === line[0]))?.[0];
  useEffect(() => {
    if (flipped.length !== 2) return;
    setLocked(true);
    const [a, b] = flipped;
    const same = cards[a] === cards[b];
    const timer = setTimeout(() => {
      if (same) setMatched((m) => [...m, a, b]);
      setFlipped([]);
      setLocked(false);
    }, 700);
    return () => clearTimeout(timer);
  }, [flipped, cards]);
  return (
    <div className="seller-card mx-auto max-w-md space-y-4 text-center">
      <h3 className="text-xl font-bold">{memory ? "Memoria MA²" : "Tres en raya"}</h3>
      <p>
        {memory
          ? matched.length === 8
            ? `¡Completaste el juego en ${moves} intentos!`
            : `Intentos: ${moves}`
          : winner
            ? `Ganó ${winner}`
            : cells.every(Boolean)
              ? "Empate"
              : `Turno de ${turn}`}
      </p>
      <div className={memory ? "grid grid-cols-4 gap-2" : "grid grid-cols-3 gap-2"}>
        {(memory ? cards : cells).map((value, i) => (
          <button
            key={i}
            className="aspect-square rounded-2xl bg-primary/10 text-3xl font-bold transition hover:bg-primary/20 disabled:opacity-60"
            aria-label={memory ? `Tarjeta ${i + 1}` : `Casilla ${i + 1}`}
            disabled={
              memory
                ? locked || matched.includes(i) || flipped.includes(i)
                : Boolean(value || winner)
            }
            onClick={() => {
              if (memory) {
                setFlipped((a) => [...a, i]);
                if (flipped.length === 1) setMoves((m) => m + 1);
              } else {
                setCells((a) => a.map((v, j) => (i === j ? turn : v)));
                setTurn((t) => (t === "✕" ? "○" : "✕"));
              }
            }}
          >
            {memory ? (matched.includes(i) || flipped.includes(i) ? value : "?") : value}
          </button>
        ))}
      </div>
      <Button
        variant="outline"
        onClick={() => {
          setCells(Array(9).fill(""));
          setTurn("✕");
          setCards(
            ["🍿", "🎬", "🎵", "🎮", "🍿", "🎬", "🎵", "🎮"].sort(() => Math.random() - 0.5),
          );
          setFlipped([]);
          setMatched([]);
          setMoves(0);
          setLocked(false);
        }}
      >
        Volver a jugar
      </Button>
    </div>
  );
}
