import { pendingValidation, matchesExpiryFilter, stockExpiryQueueState, isStockClosure } from "@/lib/stock/profile-occupancy";
import { stockCredentialsText } from "@/lib/stock/delivery-panel";
import { ReportAccountButton } from "./support-panel";
import { DeliveryCard } from "./delivery-card";
import { ReactivateStockForm, ReleaseStockForm, RenewStockForm } from "./stock-validity-form";
import { isParamountProfile, providerValidationStatus, providerValidity, releaseBlock } from "@/lib/stock/validity";
import { StockManagerDialog } from "@/components/catalog/stock-manager-dialog";
import { CyberDocsOrdersDialog } from "@/components/catalog/cyberdocs-orders-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OrderDocumentButton } from "@/components/catalog/order-document-button";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download, RefreshCw, Settings } from "lucide-react";
import { deliveryPlatformLabel, stockPlatform, platformCatalogName } from "@/lib/stock/master-products";
import { StockPlatformMark } from "./stock-platform-mark";
import { copyText } from "@/lib/browser/clipboard";
import { ComboDeliveryCard } from "./combo-delivery-card";
import { comboServices } from "@/lib/stock/combo-delivery";
import { comboCopyCredentials, comboRename } from "@/lib/stock/combo.functions";
import type { WebOrderRow } from "@/components/customer/web-orders";
import type { CyberDocsOrder } from "@/lib/cyberdocs/types";
import { cyberdocsCopyCredentials, cyberdocsListOrders, cyberdocsRenewalContacted, cyberdocsUpdateRenewal, cyberdocsUpdateWhatsApp } from "@/lib/cyberdocs/cyberdocs.functions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InventoryFilterMenu } from "./inventory-filter-menu";
import { Input } from "@/components/ui/input";
import { stockAdminCancelAssignment, stockAdminStillWorking, stockAdminHistory, stockAdminList, stockAdminRenewal, stockAdminReactivate, stockAdminVerifyFamily, stockAdminVerifyUnit, stockAdminReleasedSales } from "@/lib/stock/stock.functions";
import { businessToday, expiresAfterMonths } from "@/lib/stock/duration";
import { compareDeliveries, deliveryDateKey, deliveryDateLabel, newestDeliveryFirst } from "@/lib/stock/delivery-sort";
import { daysRemaining, renewalTone, TONE_CLASSES, DEFAULT_RENEWAL_LIMITS, type RenewalLimits } from "@/lib/stock/traffic-light";
import { getSavedCode } from "@/lib/notify/client";
import type { StockItem } from "@/lib/stock/types";
import { money, phoneNumber, validWhatsApp, type OpsRecord } from "@/lib/workspace/model";
import { EmptyState, errorText, exportRows, ResourcePanel } from "./resource-panel";
import { BusinessTools } from "@/components/catalog/business-tools";
import { menusList } from "@/lib/menus/menus.functions";
import type { MenuBusiness } from "@/lib/menus/types";
export function StockInsights({ sales = false, showSummary = true, limits=DEFAULT_RENEWAL_LIMITS, onChanged, scope, comboRecords=[], manualRecords=[], clients=[], onShowClosed, webRows=[], refreshKey=0 }: { sales?: boolean; showSummary?:boolean; limits?:RenewalLimits; onChanged?:()=>void; scope?:"deliveries"|"review"|"closed"|"vigencias"; comboRecords?:OpsRecord[]; manualRecords?:OpsRecord[]; clients?:OpsRecord[]; onShowClosed?:()=>void; webRows?:WebOrderRow[]; refreshKey?:number }) {
  const [items, setItems] = useState<StockItem[]>([]);
  const [releasedSales, setReleasedSales] = useState<StockItem[]>([]);
  const [pendingOrderIds,setPendingOrderIds]=useState<Set<string>>(new Set());
  const [completedOrders, setCompletedOrders] = useState<CyberDocsOrder[]>([]);
  const [deliveryOrder, setDeliveryOrder] = useState<"oldest" | "newest">(newestDeliveryFirst);
  const webById = new Map(webRows.map(order => [order.id, order]));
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
  const [editorStock, setEditorStock] = useState<StockItem | null>(null);
  const [editorOrder, setEditorOrder] = useState<OpsRecord | null>(null);
  const [cancelTarget,setCancelTarget]=useState<StockItem|null>(null);
  const [dialog, setDialog] = useState<{title: string; content: ReactNode} | null>(null);
  const compactDeliveries = scope === "deliveries" || scope === "vigencias";
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const data = { code: getSavedCode() };
      const [current, orders, released] = await Promise.all([
        stockAdminList({ data }),
        scope === "deliveries" || scope === "vigencias" || scope === "closed" ? cyberdocsListOrders({ data }) : Promise.resolve([]),
        sales || compactDeliveries ? stockAdminReleasedSales({ data: {...data,referencesOnly: !sales && scope==="vigencias"} }) : Promise.resolve([]),
      ]);
      setPendingOrderIds(new Set(orders.filter(order=>!["completed","cancelled","rejected"].includes(order.status)).map(order=>order.id)));
      setCompletedOrders(orders.filter(order => order.status === "completed"));
      setItems(sales ? [...current, ...released] : current);
      setReleasedSales(released);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      setLoaded(true);
    }
  };
  useEffect(() => {
    void load();
  }, [refreshKey]);
  const today = businessToday();
  const archivedByOrder = new Map(releasedSales.filter(row => row.relatedOrderId).map(row => [row.relatedOrderId, row]));
  const ordersByAlias = new Map<string,CyberDocsOrder>();
  for(const order of completedOrders) for(const alias of [order.id,order.notificationOrderId,order.protectedDeliveryId]) if(alias) ordersByAlias.set(alias,order);
  const trackingItems = items.map(row=>{
    const linkedOrder=ordersByAlias.get(row.relatedOrderId)||ordersByAlias.get(row.protectedDeliveryId);
    return linkedOrder?{...row,clientName:row.clientName||linkedOrder.clientName,clientWhatsapp:row.clientWhatsapp||linkedOrder.whatsapp,deliveredOn:linkedOrder.deliveredOn||row.deliveredOn,expiresOn:row.expiresOn||linkedOrder.expiresOn}:row;
  });
  const parents = new Set(trackingItems.map((i) => i.parentStockId));
  const trackingById = new Map(trackingItems.map(item => [item.id, item]));
  const providerCheck = (item: StockItem) => {
    const parent = item.parentStockId ? trackingById.get(item.parentStockId) : undefined;
    return providerValidationStatus(providerValidity(item, parent), item.providerVerifiedOn, today);
  };
  const assigned = trackingItems
    .filter(
      (r) =>
        (sales ? (!parents.has(r.id) && r.accountType!=="split_parent" && r.status!=="available") :
          (Boolean(r.clientName || r.deliveredOn || r.relatedOrderId || r.protectedDeliveryId) || (r.status==="expired" && !parents.has(r.id) && r.accountType!=="split_parent") || r.status==="review" || Boolean(r.expiresOn && r.expiresOn<=today) || Boolean(providerCheck(r)))) &&
        `${r.platform} ${stockPlatform(r.platform).label} ${r.clientName} ${r.clientWhatsapp} ${r.username||""} ${r.profileName||""} ${r.provider||""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
  const tone=(r:StockItem)=>r.status==="expired" && !parents.has(r.id) && r.accountType!=="split_parent"?"expired":renewalTone(daysRemaining(r.expiresOn,today),limits);
  const countdownText=(expiresOn:string|null|undefined)=>{const remaining=daysRemaining(expiresOn||null,today);return remaining===null?"Sin vigencia":remaining===0?"Vence hoy":remaining===2?"Vence en 2 días":remaining<0?`Vencido hace ${Math.abs(remaining)} días`:`${remaining} días`;};
  const queueState=(r:StockItem)=>{const remaining=daysRemaining(r.expiresOn,today);return stockExpiryQueueState(r,remaining!==null&&remaining<0);};
  const isReview=(r:StockItem)=>queueState(r)==="review";
  const isClosed=(r:StockItem)=>queueState(r)==="closed";
  const needsValidation=(r:StockItem)=>!isClosed(r) && (["review","expired"].includes(queueState(r)) || Boolean(providerCheck(r)));
  const isDelivered=(r:StockItem)=>!isClosed(r)&&!needsValidation(r)&&Boolean(r.deliveredOn||r.clientName)&&r.status!=="available";
  const hasDelivery = (r: StockItem) => Boolean(r.deliveredOn || r.protectedDeliveryId || isDelivered(r));
  const inScope=(r:StockItem)=>!sales&&scope!=="closed"&&(isClosed(r)||r.status==="available"&&r.renewalStatus==="Acceso verificado"&&(!r.expiresOn||r.expiresOn>=today))?false:scope==="vigencias"?!pendingOrderIds.has(r.relatedOrderId)&&(needsValidation(r)||isDelivered(r)):scope==="review"?needsValidation(r):scope==="closed"?isClosed(r):scope==="deliveries"?!isClosed(r)&&!pendingOrderIds.has(r.relatedOrderId)&&(hasDelivery(r)||needsValidation(r)):true;
  const scoped=assigned.filter(inScope).filter(r=>!scope||scope==="closed"||(!parents.has(r.id)&&r.accountType!=="split_parent")).filter(r=>(!platform||platformCatalogName(r.platform)===platform)&&(kind==="all"||r.stockKind===kind));
  const rows = scoped.filter((r) => {
      if (sales) return Boolean(r.deliveredOn);
      if(compactDeliveries)return days==="review"?needsValidation(r):matchesExpiryFilter(r,tone(r),days);
      if(scope==="review"||scope==="closed")return days==="all"||tone(r)===days;
      if(days==="review")return isReview(r);
      return !isReview(r) && (days==="all" || tone(r)===days);
    }).sort((a,b)=>sales?(b.deliveredOn||"").localeCompare(a.deliveredOn||""):scope==="review"||scope==="closed"?(b.expiresOn||"").localeCompare(a.expiresOn||""):(a.expiresOn||"9999").localeCompare(b.expiresOn||"9999"));
  const requiresCheck = (row: StockItem) => !sales && needsValidation(row);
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
  const comboUnitsByStock = new Map<string, { record: OpsRecord; service: ReturnType<typeof comboServices>[number] }[]>();
  for (const record of comboRecords) for (const service of comboServices(record)) {
    const entries = comboUnitsByStock.get(service.id) || [];
    entries.push({ record, service });
    comboUnitsByStock.set(service.id, entries);
  }
  const priorCombo = (row: StockItem) => comboUnitsByStock.get(row.originalStockId || row.id)?.find(
    link => link.service.originalDelivered === row.deliveredOn && link.service.originalOrder === row.relatedOrderId,
  )?.record;
  const groupedRows = new Map<string, StockItem[]>();
  for (const row of visibleRows) {
    const combo = comboById.get(row.relatedOrderId) || priorCombo(row);
    const id = scope === "deliveries" && combo ? combo.id : row.id;
    const group = groupedRows.get(id) || [];
    group.push(row);
    groupedRows.set(id, group);
  }
  const closedUnitsByCombo = new Map<string, Set<string>>();
  const presentComboIds = new Set<string>();
  for (const row of trackingItems) {
    const combo = comboById.get(row.relatedOrderId) || priorCombo(row);
    if (!combo) continue;
    if (isClosed(row)) {
      const closed = closedUnitsByCombo.get(combo.id) || new Set<string>();
      closed.add(row.id);
      closedUnitsByCombo.set(combo.id, closed);
    } else {
      presentComboIds.add(combo.id);
    }
  }
  if (scope === "deliveries" && !platform && kind === "all" && days === "all") {
    for (const combo of comboRecords) {
      const client = clientById.get(combo.data.clientId);
      if ((!closedUnitsByCombo.has(combo.id) || presentComboIds.has(combo.id)) && !groupedRows.has(combo.id) && `${combo.title} ${client?.title || ""} ${combo.data.message || ""}`.toLowerCase().includes(query.trim().toLowerCase()))
        groupedRows.set(combo.id, []);
    }
  }
  const representedManual=new Set(trackingItems.filter(row=>(inScope(row)||isClosed(row))&&!parents.has(row.id)&&row.accountType!=="split_parent").flatMap(row=>[row.relatedOrderId,row.protectedDeliveryId]).filter(Boolean));
  for(const sale of releasedSales) if(sale.relatedOrderId)representedManual.add(sale.relatedOrderId);
  if(scope==="deliveries") for(const sale of releasedSales){
    const combo=comboById.get(sale.relatedOrderId)||priorCombo(sale);
    if(!combo||!sale.originalStockId)continue;
    const closed=closedUnitsByCombo.get(combo.id) || new Set<string>();
    closed.add(sale.originalStockId);
    closedUnitsByCombo.set(combo.id,closed);
    if(!groupedRows.get(combo.id)?.length && comboServices(combo).every(x=>closed.has(x.id)))groupedRows.delete(combo.id);
  }
  const externalAliases = new Set(completedOrders.flatMap(order => [order.id, order.notificationOrderId, order.protectedDeliveryId]).filter(Boolean));
  const representedStock = new Set(trackingItems.filter(row => (inScope(row) || isClosed(row)) && !parents.has(row.id) && row.accountType !== "split_parent").map(row => row.id));
  const externalOrders=compactDeliveries&&kind==="all"?completedOrders.filter(order=>
    !isStockClosure(order.renewalStatus)&&
    ![order.id,order.notificationOrderId,order.protectedDeliveryId].some(alias=>alias&&representedManual.has(alias))&&
    !representedStock.has(order.stockItemId||"")&&
    (!platform||platformCatalogName(order.serviceName)===platform)&&
    `${order.serviceName} ${order.clientName} ${order.whatsapp} ${order.cyberdocsOrderId}`.toLowerCase().includes(query.trim().toLowerCase())
  ):[];
  const matchesValidity = (expires: string | null | undefined, renewalStatus?:string) =>
    matchesExpiryFilter({status:"completed",renewalStatus}, renewalTone(daysRemaining(expires ?? null, today),limits),days);
  const matchesOrder = (order:CyberDocsOrder, filter:string) =>
    matchesExpiryFilter(order,renewalTone(daysRemaining(order.expiresOn,today),limits),filter);
  const validationCount = scoped.filter(needsValidation).length +
    externalOrders.filter(order=>matchesOrder(order,"review")).length;
  const manualRows = scope === "deliveries" && kind === "all" ? manualRecords.filter(record =>
    !isStockClosure(record.data.renewalStatus) && !representedManual.has(record.id) && !externalAliases.has(record.id) &&
    matchesValidity(archivedByOrder.get(record.id)?.expiresOn || record.data.expiresOn,record.data.renewalStatus) &&
    (!platform || platformCatalogName(record.data.platform || record.title) === platform) &&
    `${record.title} ${clientById.get(record.data.clientId)?.title || ""} ${clientById.get(record.data.clientId)?.data.whatsapp || ""}`
      .toLowerCase().includes(query.trim().toLowerCase())) : [];
  const manualDate=(record:OpsRecord)=>record.data.deliveredOn||record.data.completedAt||(record.data.manualStockId?record.createdAt:record.updatedAt)||record.createdAt;
  const entries: { id: string; group: StockItem[]; date: string; manual?: OpsRecord; external?: CyberDocsOrder; web?: WebOrderRow }[] = [...groupedRows].map(([id,group])=>{const combo=comboById.get(id),row=group[0],record=row?manualById.get(row.relatedOrderId)||manualById.get(row.protectedDeliveryId):undefined;const time=record?.createdAt||webById.get(row?.relatedOrderId||"")?.createdAt||orderDeliveryDates[row?.relatedOrderId||""];return {id,group,manual:undefined as OpsRecord|undefined,date:combo?deliveryDateKey(combo.data.deliveredOn || row?.deliveredOn || combo.createdAt, combo.createdAt):deliveryDateKey(row?.deliveredOn||time,time)}});
  for(const manual of manualRows)entries.push({id:manual.id,group:[],manual,date:deliveryDateKey(manualDate(manual))});
  if (scope === "deliveries") {
    for (const order of externalOrders) {
      if (!matchesOrder(order,days)) continue;
      entries.push({ id: order.id, group: [], external: order, date: deliveryDateKey(order.deliveredOn || order.finalizedAt || order.createdAt, order.finalizedAt || undefined) });
    }
    for (const web of webRows) {
      if (representedManual.has(web.id) || externalAliases.has(web.id) || kind !== "all" ||
          (platform && platformCatalogName(web.platform || "") !== platform) ||
          !matchesValidity(web.expiresOn) ||
          !web.search.toLowerCase().includes(query.trim().toLowerCase())) continue;
      entries.push({ id: web.id, group: [], web, date: deliveryDateKey(web.createdAt) });
    }
    entries.sort((a, b) => compareDeliveries(a, b, deliveryOrder));
  }
  if (scope === "closed" && kind === "all") {
    for (const order of completedOrders) {
      if (!isStockClosure(order.renewalStatus) ||
        (order.stockItemId && representedStock.has(order.stockItemId)) ||
        [order.id, order.notificationOrderId, order.protectedDeliveryId].some(alias => alias && representedManual.has(alias)) ||
        (platform && platformCatalogName(order.serviceName) !== platform) ||
        (days !== "all" && renewalTone(daysRemaining(order.expiresOn, today), limits) !== days) ||
        !`${order.serviceName} ${order.clientName} ${order.whatsapp}`.toLowerCase().includes(query.trim().toLowerCase())) continue;
      entries.push({id:order.id,group:[],external:order,date:deliveryDateKey(order.deliveredOn || order.finalizedAt || order.createdAt)});
    }
  }
  if (scope === "closed") entries.sort(compareDeliveries);
  if(scope==="vigencias"){
    for(const order of externalOrders){
      if (!matchesOrder(order,days)) continue;
      entries.push({id:order.id,group:[],external:order,date:order.expiresOn||"9999-12-31"});
    }
    entries.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  }
  const closeFamily = async (root: StockItem, family: StockItem[]) => {
    if (!window.confirm("¿Marcar como sin suscripción la cuenta y todos sus perfiles?")) return;
    setBusy(true);
    try {
      await stockAdminVerifyFamily({data:{code:getSavedCode(),root:root.id,
        members:family.map(row=>({id:row.id,version:row.updatedAt})),active:false}});
      await load();
      onChanged?.();
      toast.success("Cuenta y perfiles sin suscripción");
    } catch (error) { toast.error(errorText(error)); }
    finally { setBusy(false); }
  };
  const verifyUnit = async (item: StockItem, active: boolean, expiresOn?: string, accessRecovered?: boolean) => {
    if (!active && !confirm("¿Confirmas que esta unidad ya no tiene suscripción? Pasará a Vencidas.")) return false;
    setBusy(true);
    try {
      const result = await stockAdminVerifyUnit({data:{code:getSavedCode(),id:item.id,version:item.updatedAt,active,expiresOn,accessRecovered}});
      await load(); onChanged?.();
      toast.success(result.status === "review" ? "Perfil pendiente de recuperación" : active ? "Cuenta disponible" : "Baja confirmada");
      return true;
    } catch (e) { toast.error(errorText(e)); return false; }
    finally { setBusy(false); }
  };
  const cancelAssignment=async()=>{
    if(!cancelTarget||busy)return;
    setBusy(true);
    try{
      await stockAdminCancelAssignment({data:{code:getSavedCode(),id:cancelTarget.id,accessRecovered:true,version:cancelTarget.updatedAt}});
      setCancelTarget(null);
      await load(); onChanged?.(); toast.success("Cuenta recuperada");
    }catch(error){toast.error(errorText(error));}finally{setBusy(false);}
  };
  const openRelease = (item: StockItem, date: string, blocked: string) => {
    if (blocked) return toast.error(blocked);
    setDialog({ title: "Liberar cuenta", content: <ReleaseStockForm date={date} paramount={isParamountProfile(item)} onConfirm={async (value, accessRecovered) => {
      const saved = await verifyUnit(item, true, value, accessRecovered);
      if (saved) setDialog(null);
      return saved;
    }} /> });
  };
  const markNoRenewal = (item: StockItem) => verifyUnit(item, false);
  const stillWorking = async (item: StockItem) => {
    setBusy(true);
    try {
      await stockAdminStillWorking({data:{code:getSavedCode(),id:item.id,version:item.updatedAt}});
      await load(); onChanged?.();
      toast.success("Acceso verificado");
    } catch (cause) { toast.error(errorText(cause)); }
    finally { setBusy(false); }
  };
  const saveRenewal=async(r:StockItem,date?:string,moveId?:string,payment?:import("@/lib/stock/stock.server").RenewalPayment)=>{
    setBusy(true);
    try{
      const linkedOrder=ordersByAlias.get(r.relatedOrderId)||ordersByAlias.get(r.protectedDeliveryId);
      await stockAdminRenewal({data:{code:getSavedCode(),id:r.id,version:r.updatedAt,expiresOn:date,moveId,payment}});
      if(linkedOrder&&!date) await cyberdocsRenewalContacted({data:{code:getSavedCode(),orderId:linkedOrder.id}});
      setRenewing(null);await load();onChanged?.();toast.success(date?"Renovación guardada":"Marcado como avisado");
      return true;
    } catch(e){toast.error(errorText(e)); return false;}finally{setBusy(false);}
  };
  function openExternalOrder(order: CyberDocsOrder) {
    setDialog({ title: "Editar pedido", content:
      <CyberDocsOrdersDialog key={order.id} embedded initialSelectedId={order.id} stage="deliveries" /> });
  }
  function openCredentials(copy: string | (() => Promise<string>) | undefined, documentId?: string) {
    if (!documentId && !copy) return;
    const copyCredentials = async () => {
      if (!copy) return;
      try { await copyText(copy); toast.success("Credenciales copiadas"); }
      catch (cause) { toast.error(errorText(cause)); }
    };
    if (!documentId) { void copyCredentials(); return; }
    setDialog({ title: "Credenciales", content: <div className="flex flex-wrap gap-2">
      {copy && <Button variant="outline" onClick={() => void copyCredentials()}>Copiar credenciales</Button>}
      <OrderDocumentButton id={documentId} />
    </div> });
  }
  function markExternalNotice(order: CyberDocsOrder) {
    setBusy(true);
    void cyberdocsRenewalContacted({ data: { code: getSavedCode(), orderId: order.id } })
      .then(async () => { await load(); onChanged?.(); toast.success("Aviso registrado"); })
      .catch(cause => toast.error(errorText(cause))).finally(() => setBusy(false));
  }
  async function renewExternal(order: CyberDocsOrder, expiresOn: string) {
    setBusy(true);
    try {
      await cyberdocsUpdateRenewal({ data: { code: getSavedCode(), orderId: order.id,
        deliveredOn: order.deliveredOn || "", expiresOn, warningDays: order.renewalWarningDays || 3 } });
      setDialog(null);
      await load();
      onChanged?.();
      toast.success("Vigencia actualizada");
    } catch (cause) { toast.error(errorText(cause)); }
    finally { setBusy(false); }
  }
  const review = async (r: StockItem, action: "release" | "expire") => {
    if (action === "expire") return markNoRenewal(r);
    openRelease(r, providerValidity(r, items.find(item => item.id === r.parentStockId)), releaseBlock(r, today));
  };
  return (
    <div className="space-y-4">
      {editorStock && <StockManagerDialog key={editorStock.id} initialEdit={editorStock} initialItems={items}
        onEditClose={saved => { setEditorStock(null); if (saved) { void load(); onChanged?.(); } }} />}
      {editorOrder && <ResourcePanel key={editorOrder.id} module="requests" records={[...clients, editorOrder]} entries={[]}
        initialEdit={editorOrder} renderRows={() => null} onEditClose={() => setEditorOrder(null)}
        reload={async () => { await load(); onChanged?.(); }} />}
      {cancelTarget && <Dialog open onOpenChange={open=>{if(!open&&!busy)setCancelTarget(null)}}>
        <DialogContent><DialogHeader><DialogTitle>¿Estás seguro?</DialogTitle>
          <DialogDescription>Cancelar asignación y recuperar cuenta · {cancelTarget.platform} {cancelTarget.profileName} · {cancelTarget.clientName}. Confirma que retiraste el acceso anterior a esta unidad, que funciona y que los demás perfiles conservan su acceso.</DialogDescription>
        </DialogHeader><div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={()=>setCancelTarget(null)}>Cancelar</Button>
          <Button disabled={busy} onClick={cancelAssignment}>Sí</Button>
        </div></DialogContent>
      </Dialog>}
      {dialog && <Dialog open onOpenChange={open => { if (!open) { if (dialog.title === "Editar pedido") { void load(); onChanged?.(); } setDialog(null); } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>{dialog.title}</DialogTitle>
            <DialogDescription className="sr-only">Acciones del servicio seleccionado</DialogDescription></DialogHeader>
          {dialog.content}
        </DialogContent>
      </Dialog>}
      {scope==="closed"&&<h2 className="text-sm font-semibold">Historial de bajas</h2>}
      <div className="flex items-center gap-1.5">
        <Input className="h-10 min-w-0 flex-1" aria-label="Buscar ventas o vencimientos" value={query}
          onChange={(event) => setQuery(event.target.value)} placeholder="Buscar…" />
        {!sales&&<InventoryFilterMenu count={Number(Boolean(platform))+Number(kind!=="all")+Number(days!=="all")+Number(scope==="deliveries"&&deliveryOrder!=="newest")} onClear={()=>{setPlatform("");setKind("all");setDays("all");setDeliveryOrder(newestDeliveryFirst);}}>
          {scope&&<>
            <label className="grid gap-1.5 text-xs font-medium"><span>Plataforma</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">Todas</option>{[...new Set([...assigned.filter(inScope).map(r=>platformCatalogName(r.platform)),...(scope==="deliveries"?manualRecords.map(r=>platformCatalogName(r.data.platform||r.title)):[]),...(compactDeliveries?externalOrders.map(order=>platformCatalogName(order.serviceName)):[])])].sort((a,b)=>a.localeCompare(b,"es")).map(name=><option key={name}>{name}</option>)}</select></label>
            <label className="grid gap-1.5 text-xs font-medium"><span>Tipo de cuenta</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">Todos</option><option value="complete">Completas</option><option value="profile">Perfiles</option></select></label>
          </>}
          <label className="grid gap-1.5 text-xs font-medium"><span>Vigencia</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={days} onChange={e=>setDays(e.target.value)}>{[["all","Todos"],...(!scope||scope==="vigencias"||scope==="deliveries"?[["review","Validar cuenta"]]:[]),["expired","⚫ Vencidos"],["red",`🔴 0–${limits.red} días`],["yellow",`🟡 ${limits.red+1}–${limits.yellow} días`],["green",`🟢 ${limits.yellow+1}+ días`],["unknown","Sin fecha"]].map(([v,l])=>{const stockCount=compactDeliveries?scoped.filter(r=>v==="review"?needsValidation(r):matchesExpiryFilter(r,tone(r),v)).length:v==="review"?scoped.filter(isReview).length:scoped.filter(r=>(scope==="review"||scope==="closed"||!isReview(r))&&(v==="all"||tone(r)===v)).length;const orderCount=externalOrders.filter(order=>matchesOrder(order,v)).length;return <option key={v} value={v}>{l} ({stockCount+orderCount})</option>})}</select></label>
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
      {!sales&&scope&&!busy&&<p className="px-1 text-sm text-muted-foreground" role="status"><strong className="text-foreground">{scope==="deliveries"||scope==="vigencias"||scope==="closed"?entries.length:rows.length}</strong> {scope==="vigencias"?"servicios · "+validationCount+" cuentas por validar":scope==="review"?"pendientes de validar":scope==="closed"?"bajas confirmadas":"entregas y vigencias"}</p>}
      {sales && showSummary ? (
        <div className="seller-grid">
          <article className="seller-card">
            <p>Ventas registradas</p>
            <strong className="text-3xl">{rows.length}</strong>
          </article>
          <article className="seller-card">
            <p>Importe de ventas</p>
            <strong className="text-3xl">{money(rows.reduce((s, r) => s + r.salePrice, 0))}</strong>
            <p className="text-xs text-muted-foreground">
              {rows.filter((r) => !r.salePrice).length} ventas sin precio. Los cobros se consultan en Finanzas.
            </p>
          </article>
          <article className="seller-card"><p>Ganancia estimada</p><strong className="text-3xl">{money(rows.filter(r=>r.cost!=null&&r.cost>0&&r.salePrice>0&&!r.parentStockId).reduce((n,r)=>n+r.salePrice-(r.cost??0),0))}</strong><p className="text-xs text-muted-foreground">Solo ventas con costo individual registrado; no incluye gastos.</p></article>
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
          if (web) return <DeliveryCard key={id} deliveredOn={date} platform={web.platform || "Servicio"} client={web.client}
            expiry={web.expiresOn} amount={web.amount} phone={web.whatsapp} countdown={countdownText(web.expiresOn)}
            daysLeft={daysRemaining(web.expiresOn ?? null, today)} tone={TONE_CLASSES[renewalTone(daysRemaining(web.expiresOn ?? null, today), limits)]}
            edit={() => setDialog({ title: "Pedido de la tienda", content: web.content })}
            credentials={web.credentials ? () => setDialog({ title: "Credenciales", content: <div className="flex flex-wrap gap-2">{web.credentials}</div> }) : undefined} />;
          if (external) {
            const daysLeft = daysRemaining(external.expiresOn, today);
            const closed = isStockClosure(external.renewalStatus);
            return <DeliveryCard key={id} deliveredOn={date} platform={external.serviceName} client={external.clientName} phone={external.whatsapp}
              expiry={external.expiresOn} countdown={closed ? external.renewalStatus : countdownText(external.expiresOn)} daysLeft={daysLeft}
              tone={TONE_CLASSES[renewalTone(daysLeft, limits)]} edit={() => openExternalOrder(external)}
              onMark={closed ? undefined : () => markExternalNotice(external)}
              credentials={!closed && external.protectedDeliveryId ? () => openCredentials(
                () => cyberdocsCopyCredentials({ data: { code: getSavedCode(), orderId: external.id } }),
                external.protectedDeliveryId || undefined) : undefined}
              validity={closed ? undefined : { busy,
                renew: () => setDialog({ title: "Confirmar renovación", content: <RenewalForm
                  date={expiresAfterMonths(external.expiresOn || today, 1)}
                  onConfirm={value => renewExternal(external, value)} /> }) }} />;
          }
          if (manual) {
            const client = clientById.get(manual.data.clientId);
            const archived = archivedByOrder.get(manual.id);
            const expiry = archived?.expiresOn || (typeof manual.data.expiresOn === "string" ? manual.data.expiresOn : null);
            const daysLeft = daysRemaining(expiry, today);
            const documentId = manual.data.orderDocumentId || (!manual.data.deliveryUrl ? id : undefined);
            const text = [manual.data.reply === "Entrega manual" ? "" : manual.data.reply, manual.data.deliveryUrl].filter(Boolean).join("\n");
            return <DeliveryCard key={id} deliveredOn={date} platform={manual.data.platform || manual.title} client={client?.title}
              phone={client?.data.whatsapp} expiry={expiry} amount={manual.data.amount ? Number(manual.data.amount) : undefined}
              countdown={archived ? "Liberada" : countdownText(expiry)} daysLeft={daysLeft} tone={TONE_CLASSES[archived ? "expired" : renewalTone(daysLeft, limits)]}
              edit={() => setEditorOrder(manual)}
              stockAccess={archived ? {username:archived.username,password:archived.password,message:"",share:false} : undefined}
              credentials={!archived && (documentId || text) ? () => openCredentials(text ? async () => text : undefined, documentId) : undefined} />;
          }
          const combo=scope==="deliveries"?comboById.get(id):undefined;
          const units=group.map((r) => {
            const linkedOrder=ordersByAlias.get(r.relatedOrderId)||ordersByAlias.get(r.protectedDeliveryId);
            const root = trackingItems.find(item=>item.id===(r.parentStockId||r.id));
            const allProfiles = root ? items.filter(item=>item.parentStockId===root.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id)) : [];
            const checking = (scope==="vigencias"||requiresCheck(r)) && Boolean(root);
            const family = root ? [root,...allProfiles] : [];
            const profiles = sales || scope==="closed" ? allProfiles : allProfiles.filter(item=>!isClosed(item));
            const withoutSubscription = checking && family.every(item=>item.renewalStatus==="Sin suscripción");
            const clientWhatsapp = r.clientWhatsapp || linkedOrder?.whatsapp || (!r.parentStockId ? root?.clientWhatsapp : "") || "";
            const verifiedUntil = providerValidity(r, root);
            const delta = daysRemaining(r.expiresOn, today);
            const color = tone(r);
            const { label } = stockPlatform(r.platform);
            if (compactDeliveries) {
              const linkedRequest = manualById.get(r.relatedOrderId) || manualById.get(r.protectedDeliveryId);
              const linkedClient = linkedRequest?.data.clientId ? clientById.get(String(linkedRequest.data.clientId)) : undefined;
              const webOrder = webById.get(r.relatedOrderId);
              const phone = [clientWhatsapp, linkedClient?.data.whatsapp, webOrder?.whatsapp].find(value => value && validWhatsApp(value)) || "";
              const clientPhone = phoneNumber(phone);
              const phoneMatches=clientPhone?clients.filter(candidate=>phoneNumber(candidate.data.whatsapp||"")===clientPhone):[];
              const client = linkedClient || (phoneMatches.length===1 ? phoneMatches[0] : undefined);
              const resellerComplete=client?.priceTier==="reseller"&&r.stockKind!=="profile"&&r.accountType!=="split_parent"&&!r.parentStockId;
              const accessMessage = stockCredentialsText({ ...r, username: root?.username || r.username, password: root?.password || r.password });
              const copy = [
                accessMessage,
                ...(resellerComplete ? [root?.panelUrl && "Link del panel: "+root.panelUrl, root?.panelUsername && "Usuario del panel: "+root.panelUsername,
                  root?.panelPassword && "Contraseña del panel: "+root.panelPassword] : []),
              ].filter(Boolean).join("\n");
              const closed = isClosed(r) || withoutSubscription;
              const liveCredentials = Boolean(r.deliveredOn && !r.originalStockId && !closed &&
                ["assigned", "expiring"].includes(r.status) && (!r.expiresOn || r.expiresOn >= today) && !r.supportCaseId);
              const original = items.find(item => item.id === r.id) || r;
              const releaseBlocked = releaseBlock(original, today, linkedOrder?.expiresOn);
              const canRenew = !closed && Boolean(r.clientName || r.deliveredOn) && ["assigned","expired","expiring","review"].includes(r.status);
              const docId = r.protectedDeliveryId || linkedOrder?.protectedDeliveryId || (linkedRequest ? linkedRequest.id : undefined);
              return <DeliveryCard key={r.id} embedded={Boolean(combo)} deliveredOn={r.deliveredOn || date} platform={deliveryPlatformLabel(label)} serviceType={r.stockKind === "profile" ? "Perfil" : "Completa"}
                footer={!closed && <div className="flex flex-wrap gap-2">
                  {r.deliveredOn && <ReportAccountButton stockId={r.id} replacement />}
                  <ReportAccountButton stockId={r.id} compact />
                  {needsValidation(r) && !r.supportCaseId && !r.familyHoldCaseId && <Button size="sm" className="min-h-11" disabled={busy} onClick={() => void stillWorking(r)}>Sigue funcionando</Button>}
                  {r.providerVerifiedOn && <span className="text-xs">Validada el {deliveryDateLabel(r.providerVerifiedOn)}</span>}
                </div>}
                administration={scope === "deliveries" ? {
                  copy: resellerComplete && liveCredentials && copy!==accessMessage ? () => openCredentials(copy) : undefined,
                  document: docId && liveCredentials ? () => openCredentials(undefined, docId) : undefined,
                  history: items.some(item => item.id === r.id) ? async () => {
                    try {
                      const history = await stockAdminHistory({ data: { code: getSavedCode(), id: r.id } });
                      setDialog({ title: "Historial de Stock", content: history.length
                        ? <ul className="grid max-h-[60dvh] gap-2 overflow-y-auto">{history.map(event => <li key={event.id}
                            className="rounded-lg border p-2 text-sm"><b>{event.action}</b> · {deliveryDateLabel(event.createdAt)}</li>)}</ul>
                        : <p className="text-sm">Sin movimientos registrados.</p> });
                    } catch (cause) { toast.error(errorText(cause)); }
                  } : undefined,
                  cost: r.cost, provider: r.provider, acquiredOn: r.acquiredOn,
                  durationMonths: r.durationMonths,
                } : undefined}
                client={r.clientName || linkedClient?.title} phone={phone} expiry={r.expiresOn} amount={webOrder?.amount ?? r.salePrice}
                countdown={closed ? "Sin suscripción" : (!r.expiresOn && providerCheck(r)) || countdownText(r.expiresOn)}
                providerNotice={!closed ? providerCheck(r) : ""} daysLeft={delta} tone={TONE_CLASSES[closed ? "expired" : color]}
                edit={() => linkedOrder ? openExternalOrder(linkedOrder) : linkedRequest ? setEditorOrder(linkedRequest) : setEditorStock(items.find(item => item.id === r.id) || r)}
                credentials={!closed && webOrder?.credentials ? () => setDialog({ title: "Credenciales", content: <div className="flex flex-wrap gap-2">{webOrder.credentials}</div> }) : undefined}
                stockAccess={!r.originalStockId ? { username: root?.username || r.username, password: root?.password || r.password,
                  message: accessMessage, share: liveCredentials } : undefined}
                onMark={linkedOrder ? () => markExternalNotice(linkedOrder) : canRenew ? () => void saveRenewal(r) : undefined}
                validity={{ providerDate: verifiedUntil, releaseBlocked, busy,
                  recover: !sales && !closed && !original.familyHoldCaseId && !root?.familyHoldCaseId && !original.supportCaseId && original.deliveredOn && !pendingValidation(original.renewalStatus) &&
                    ["assigned","expiring"].includes(original.status) && verifiedUntil>=today ? ()=>setCancelTarget(original) : undefined,
                  renew: canRenew ? () => setDialog({ title: "Confirmar renovación", content: <RenewStockForm
                    expiresOn={r.expiresOn} providerExpiresOn={verifiedUntil} durationMonths={r.customerDurationMonths || r.durationMonths || 1} salePrice={r.salePrice}
                    onConfirm={async (value, moveId, payment) => {
                      const saved = await saveRenewal(r, value, moveId, payment);
                      if (saved) setDialog(null);
                      return saved;
                    }} /> }) : undefined,
                  release: !releaseBlocked ? () => openRelease(r, verifiedUntil, "") : undefined,
                  close: !closed && (r.status !== "available" || Boolean(providerCheck(r))) ? () => void markNoRenewal(r) : undefined,
                }} />;
            }
            return <details className="seller-disclosure" key={r.id}>
                <summary>
                  <StockPlatformMark name={label}/>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{checking && profiles.length ? `${profiles.length} perfiles vinculados` : `${r.clientName || "Sin cliente"} · ${r.stockKind === "profile" ? "Perfil" : "Completa"}`}</span>
                    {!sales && <span className="block text-xs text-muted-foreground">{r.expiresOn ? `Vence: ${r.expiresOn.split("-").reverse().join("/")}` : "Sin fecha de vigencia"}</span>}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1"><span className={`rounded-full border px-2 py-1 text-xs font-bold ${TONE_CLASSES[isClosed(r)||withoutSubscription?"expired":color]}`}>{isClosed(r)||withoutSubscription?"Sin suscripción":color === "expired" ? "Vencido" : delta === null ? "Sin fecha" : delta === 0 ? "Vence hoy" : `${delta} día${delta === 1 ? "" : "s"}`}</span>{scope==="review"&&<span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">Por validar</span>}</span>
                </summary>
              <div className="seller-disclosure-body">
              {linkedOrder&&<Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{const value=window.prompt("WhatsApp del cliente",r.clientWhatsapp||linkedOrder.whatsapp);if(value===null)return;setBusy(true);void cyberdocsUpdateWhatsApp({data:{code:getSavedCode(),orderId:linkedOrder.id,whatsapp:value}}).then(async()=>{await load();onChanged?.();toast.success("WhatsApp actualizado");}).catch(e=>toast.error(errorText(e))).finally(()=>setBusy(false));}}>Editar WhatsApp</Button>}
              <p className="text-xs text-muted-foreground">
                {sales ? `Entrega: ${r.deliveredOn} · ${money(r.salePrice)}${r.renewalStatus==="Liberada"?` · Liberada: ${r.createdAt.slice(0,10)}`:""}` : `Vencimiento del cliente / base: ${r.expiresOn || "Sin asignar"}`}
              </p>

              {scope==="closed" && <>
                <DeliveryCard platform={deliveryPlatformLabel(label)} serviceType={r.stockKind==="profile"?"Perfil":"Completa"}
                  embedded client={r.clientName} phone={clientWhatsapp} amount={r.salePrice}
                  countdown={r.renewalStatus} tone={TONE_CLASSES.expired}
                  stockAccess={{username:root?.username || r.username,password:root?.password || r.password,message:"",share:false}}
                  validity={{providerDate:verifiedUntil,busy}}
                  administration={{cost:r.cost,provider:r.provider,acquiredOn:r.acquiredOn,
                    history:async()=>{
                      try {
                        const events=await stockAdminHistory({data:{code:getSavedCode(),id:r.id}});
                        setDialog({title:"Historial de la cuenta",content:<ul className="grid gap-2">
                          {events.map(event=><li key={event.id}>{deliveryDateLabel(event.createdAt)} · {event.action} · {event.detail}</li>)}</ul>});
                      } catch(cause){toast.error(errorText(cause));}
                    }}} />
                {!r.originalStockId && !r.parentStockId && !profiles.length && r.accountType!=="split_parent" && ["expired","review"].includes(r.status) &&
                  <Button className="min-h-11" onClick={()=>setDialog({title:"Reactivar cuenta",
                    content:<ReactivateStockForm item={r} onDone={async()=>{
                      setDialog(null);await load();onChanged?.();toast.success("Cuenta reactivada en Stock");
                    }} />})}>Reactivar cuenta</Button>}
              </>}
              {!sales&&r.renewalNotifiedAt&&<p className="mt-1 text-xs text-muted-foreground">✓ Avisado el {r.renewalNotifiedAt.slice(0,10)}</p>}

              {checking && root && <div className="mt-3 space-y-3">
                {profiles.length>0&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Perfiles asignados · {profiles.length}</summary><ul className="mt-2 divide-y">
                  {profiles.map((profile,index)=><li key={profile.id} className="py-2 text-sm">
                    <b>{profile.profileName||`Perfil ${index+1}`}</b> · {profile.clientName||"Sin cliente"} · {profile.status}
                    <p>Vence: {profile.expiresOn?profile.expiresOn.split("-").reverse().join("/"):"Sin fecha"}</p>
                    {profile.clientWhatsapp&&<p>WhatsApp: {profile.clientWhatsapp}</p>}
                  </li>)}
                </ul></details>}
                {(!profiles.length || r.id!==root.id) && <div className="seller-actions">
                  <p className="text-xs">Vigencia del proveedor: {verifiedUntil || "Sin fecha registrada"}</p>
                  <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy}
                    onClick={() => openRelease(r, verifiedUntil, releaseBlock(r, today, linkedOrder?.expiresOn))}>Liberar</Button>
                  {!withoutSubscription && <Button size="sm" variant="destructive" disabled={busy}
                    onClick={()=>void (scope?markNoRenewal(r):closeFamily(root,family))}>Sin suscripción</Button>}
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
                {!sales&&Boolean(r.clientName || r.deliveredOn)&&["assigned","expired","expiring"].includes(r.status)&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>{setRenewing(r);setNewDate(expiresAfterMonths(r.expiresOn||today,r.durationMonths||1));}}>Renovó</Button>}
                {!checking&&!sales&&Boolean(r.clientName||r.deliveredOn)&&["assigned","expired","expiring"].includes(r.status)&&<Button size="sm" variant="destructive" disabled={busy} onClick={()=>void markNoRenewal(r)}>Sin suscripción</Button>}
                {!checking&&!sales&&r.status==="review"&&<>{isReview(r)&&<Button size="sm" disabled={busy} onClick={()=>void review(r,"release")}>Funciona · Liberar</Button>}<Button size="sm" variant="outline" disabled={busy} onClick={()=>void review(r,"expire")}>Caducada</Button></>}

              </div></details>}
              {renewing?.id===r.id&&<form className="mt-3 space-y-2 rounded-xl border p-3" onSubmit={e=>{e.preventDefault();void saveRenewal(r,newDate);}}><label className="seller-field"><span>Nueva fecha de vencimiento</span><Input required type="date" value={newDate} onChange={e=>setNewDate(e.target.value)}/></label><div className="seller-actions"><Button size="sm" disabled={busy}>Confirmar renovación</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setRenewing(null)}>Cancelar</Button></div></form>}
              </div>
            </details>;
          });
          if (!combo) return units.length > 1 ? <section key={id} className="grid gap-2">{units}</section> : units[0];
          const client = clientById.get(combo.data.clientId);
          const metadata = comboServices(combo).filter(service => !closedUnitsByCombo.get(combo.id)?.has(service.id));
          const live = new Map<string, { unit: StockItem; details?: ReactNode }>(group.map((unit, index) => [unit.id, { unit, details: units[index] }]));
          for (const unit of releasedSales) if (unit.originalStockId && !live.has(unit.originalStockId) &&
            (unit.relatedOrderId === combo.id || priorCombo(unit)?.id === combo.id)) live.set(unit.originalStockId, { unit });
          const components = metadata.length ? metadata.map(service => {
            const current = live.get(service.id);
            return { ...service, platform: current?.unit.platform || service.platform || "Servicio",
              months: current?.unit.durationMonths || service.months, expires: current?.unit.expiresOn || service.expires,
              details: current?.details };
          }) : group.map((unit, index) => ({ id: unit.id, platform: unit.platform, months: unit.durationMonths || 0,
            expires: unit.expiresOn, gift: false, details: units[index] }));
          return <ComboDeliveryCard key={id} delivered={date} title={combo.title}
            client={group[0]?.clientName || client?.title || ""} phone={group[0]?.clientWhatsapp || client?.data.whatsapp || ""}
            price={Number(combo.data.amount || 0)} units={components}
            onCopy={() => openCredentials(async () => await comboCopyCredentials({ data: { code: getSavedCode(), id: combo.id } }))}
            onEdit={() => setDialog({ title: "Editar combo", content: <ComboTitleForm title={combo.title} onSave={async (title) => {
              await comboRename({ data: { code: getSavedCode(), id: combo.id, version: combo.version, title } });
              onChanged?.();
              setDialog(null);
            }} /> })}
            onHistory={() => void Promise.all([...live.values()].map(({unit}) => stockAdminHistory({ data: { code: getSavedCode(), id: unit.originalStockId || unit.id } })
                .then(history => ({ unit, history }))))
              .then(records => setDialog({ title: "Historial del combo", content: <ul className="grid gap-2 text-sm">
                <li>Entregado · {deliveryDateLabel(date)}</li>
                {combo.updatedAt !== combo.createdAt && <li>Última actualización · {deliveryDateLabel(combo.updatedAt)}</li>}
                {records.flatMap(({ unit, history }) => history.filter(event => deliveryDateKey(event.createdAt).slice(0,10) >= date.slice(0,10))
                  .map(event => <li key={event.id}>{unit.platform} · {event.action} · {deliveryDateLabel(event.createdAt)}</li>))}
              </ul> })).catch(cause => toast.error(errorText(cause)))} />;


          })}
        </div>
      )}
    </div>
  );
}
function ComboTitleForm({ title, onSave }: { title: string; onSave: (title: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return <form className="grid gap-2" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const name = String(new FormData(event.currentTarget).get("title") || "");
    setBusy(true);
    try { await onSave(name); }
    catch (cause) { toast.error(errorText(cause)); }
    finally { setBusy(false); }
  }}>
    <label className="seller-field">Nombre del combo<Input name="title" defaultValue={title} required minLength={2} maxLength={140} /></label>
    <Button disabled={busy}>Guardar</Button>
  </form>;
}
function RenewalForm({ date, onConfirm }: { date: string; onConfirm: (date: string) => Promise<void> }) {
  const [value, setValue] = useState(date);
  const [saving, setSaving] = useState(false);
  return <form className="grid gap-3" onSubmit={async event => {
    event.preventDefault();
    setSaving(true);
    try { await onConfirm(value); } finally { setSaving(false); }
  }}>
    <label className="seller-field"><span>Nueva fecha de vencimiento</span>
      <Input required type="date" value={value} onChange={event => setValue(event.target.value)} />
    </label>
    <Button type="submit" disabled={saving}>Confirmar renovación</Button>
  </form>;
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
        const eligible = sales.filter((i): i is typeof i & {cost:number} => i.cost !== null && i.cost > 0 && i.salePrice > 0 && !i.parentStockId);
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
