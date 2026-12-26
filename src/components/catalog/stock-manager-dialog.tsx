import { ReportAccountButton } from "@/components/workspace/support-panel";
import { financeListAccounts, financeRenewalPaymentsLoad } from "@/lib/workspace/finance.functions";
import type { RenewalPayment } from "@/lib/stock/stock.server";
import { platformCatalogAdd, platformCatalogLoad } from "@/lib/stock/platform-catalog.functions";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { DeliveryDates } from "@/components/workspace/delivery-dates";
import { WhatsAppNotice } from "@/components/workspace/delivery-card";
import { ReleaseStockForm, RenewStockForm } from "@/components/workspace/stock-validity-form";
import { isParamountProfile, providerValidationStatus, providerValidity, releaseBlock } from "@/lib/stock/validity";
import { isMicrosoftInvitation, stockCredentialsText, credentialsWhatsAppUrl } from "@/lib/stock/delivery-panel";
import { fileToAttachment } from "@/lib/deliveries/read-attachment";
import { opsStockOptions } from "@/lib/workspace/operations.functions";
import { ContactPhoneInput } from "@/components/workspace/contact-phone-input";
import { phoneNumber, validWhatsApp, validFullName, transferReferenceMessage } from "@/lib/workspace/model";
import { pricingLoad } from "@/lib/customer/pricing.functions";
import { pricingKey, type PriceRow } from "@/lib/customer/pricing";
import { MASTER_PLANS, stockPlatform, groupPlatforms, platformCatalogKey, platformFamily } from "@/lib/stock/master-products";
import {stockRevertPlan} from "@/lib/stock/revert";
import { duplicateComplete } from "@/lib/stock/duplicate";
import { parseStockBulkLine } from "@/lib/stock/bulk";
import { Switch } from '@/components/ui/switch';
import { customerExpiryAtDelivery, businessToday, newStockPurchaseDates, providerCoverageEndsEarly } from '@/lib/stock/duration';
import { daysRemaining } from '@/lib/stock/traffic-light';
import { ToolFrame } from '@/components/workspace/tool-frame';
import { ClientPicker } from "@/components/workspace/client-picker";
import { ProfileOccupancy } from "@/components/workspace/profile-occupancy";
import { pendingValidation, isStockClosure, profileSlot, stockExpiryQueueState } from "@/lib/stock/profile-occupancy";
import { StockPlatformMark } from "@/components/workspace/stock-platform-mark";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Clock3,
  ChevronDown,
  Archive,
  Users,
  Save,
  CalendarDays,
  Coins,
  KeyRound,
  BellRing,
  Copy,
  Download,
  FileUp,
  Eye,
  EyeOff,
  History,
  Loader2,
  MessageCircle,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Settings,
  Link2,
  Trash2,
  Warehouse,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InventoryFilterMenu } from "@/components/workspace/inventory-filter-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getSavedCode } from "@/lib/notify/client";
import { copyText } from "@/lib/browser/clipboard";
import {
  stockAdminDelete,
  stockAdminDeletedList,
  stockAdminClientReference,
  stockAdminRestoreDeleted,
  stockAdminRestoreComplete,
  stockAdminMoveProfile,
  stockAdminConvertProfiles,
  stockAdminDeliver,
  stockAdminHistory,
  stockAdminList,
  stockAdminSave,
  stockAdminStillWorking,
  stockAdminProtectedLink,
  stockAdminReview,
  stockAdminRenewal,
  stockAdminVerifyUnit,
  stockOwnerRenewal,
  stockOwnerVerifyUnit,
  stockAdminVerifyFamily,
  stockOwnerDelete,
  stockOwnerConvertProfiles,
  stockOwnerDeliver,
  stockOwnerHistory,
  stockOwnerList,
  stockOwnerSave,
  stockOwnerProtectedLink,
  stockOwnerReview,
} from "@/lib/stock/stock.functions";
import { STOCK_STATUS_LABELS, type StockItem } from "@/lib/stock/types";
import type { DeliveryAttachment } from "@/lib/deliveries/types";
import { getPrimaryFichaTemplate, renderDeliveryFicha } from "@/lib/delivery-fichas";

const isMicrosoftProduct=(platform:string)=>["microsoft","microsoft 365"].includes(platform.trim().toLowerCase());
type FeatureMap = Record<string, boolean>;
type HistoryRow = { id: string; action: string; detail: string; createdAt: string };
type StockTab = "all" | "available" | "sold" | "expiring" | "review" | "expired";
type StockDataGap = "all" | "profile_name" | "profile_pin" | "provider_expiry" | "client_expiry" | "acquisition_cost";


type PlatformOption = { id: string; label: string; platform: string; months?: number; kind?: "profile" | "complete" };
const platformOptions: { label: string; options: PlatformOption[] }[] = [
  {label:"Disney+",options:[
    {id:"disney-standard",label:"Disney+ Estándar",platform:"Disney+ Estándar",months:1},
    {id:"disney-premium",label:"Disney+ Premium",platform:"Disney+ Premium",months:1},
    {id:"disney-annual",label:"Disney+ Anual",platform:"Disney anual",months:12},
  ]},
  {label:"Netflix",options:[
    {id:"netflix-private",label:"Netflix Privado",platform:"Netflix Privado"},
    {id:"netflix-profile",label:"Netflix Perfil",platform:"Netflix",kind:"profile"},
    {id:"netflix-complete",label:"Netflix Completa",platform:"Netflix",kind:"complete"},
  ]},
  {label:"Paramount+",options:[{id:"paramount",label:"Paramount+",platform:"Paramount+"}]},
  {label:"Prime Video",options:[
    {id:"prime",label:"Prime Video",platform:"Prime Video",months:1},
    {id:"prime-six",label:"Prime Video · 6 meses",platform:"Prime Video 6M",months:6},
    {id:"prime-no-ads",label:"Prime Video Sin Anuncios",platform:"Prime Video S/A"},
  ]},
  {label:"Otras plataformas",options:MASTER_PLANS
    .filter(plan=>!/^(DIS|NET|PAR|PRI)-/.test(plan.code))
    .map(plan=>({id:plan.code,label:plan.name,platform:plan.name}))},
];
const adminPlatformOptions: typeof platformOptions = [
  {label:"Disney+",options:[{id:"disney-standard",label:"Disney+ Estándar",platform:"Disney+ Estándar",months:1},{id:"disney-premium",label:"Disney Premium",platform:"Disney Premium",months:1},{id:"disney-annual-profile",label:"Disney Anual · Perfiles",platform:"Disney Anual",months:12,kind:"profile"},{id:"disney-annual-complete",label:"Disney Anual · Completa",platform:"Disney Anual",months:12,kind:"complete"}]},
  {label:"Netflix",options:[{id:"netflix-private",label:"Netflix Privado",platform:"Netflix Privado",kind:"complete"},{id:"netflix-profile",label:"Netflix Perfil",platform:"Netflix Perfil",kind:"profile"},{id:"netflix-complete",label:"Netflix Completa",platform:"Netflix Completa",kind:"complete"}]},
  {label:"HBO Max",options:[{id:"hbo-max",label:"HBO Max",platform:"HBO Max",months:1},{id:"hbo-standard",label:"HBO Estándar",platform:"HBO Estándar",months:1},{id:"hbo-two",label:"HBO Max 2 meses",platform:"HBO Max 2 meses",months:2},{id:"hbo-three",label:"HBO Max 3 meses",platform:"HBO Max 3 meses",months:3},{id:"hbo-hulu",label:"Max + Hulu",platform:"Max + Hulu"}]},
  {label:"Paramount+",options:[{id:"paramount",label:"Paramount+",platform:"Paramount+ Premium"}]},
  {label:"Prime Video",options:[{id:"prime",label:"Prime Video",platform:"Prime Video",months:1},{id:"prime-six",label:"Prime Video 6 meses",platform:"Prime Video 6 meses",months:6},{id:"prime-no-ads",label:"Prime Video Sin Anuncios",platform:"Prime Video S/A"}]},
  {label:"ViX",options:[{id:"vix-month",label:"ViX Mensual",platform:"ViX Premium 1 mes",months:1},{id:"vix-year",label:"ViX Anual",platform:"ViX Premium Anual",months:12}]},
  {label:"Otras plataformas",options:[{id:"crunchyroll",label:"Crunchyroll",platform:"Crunchyroll Megafan"},{id:"fox-one",label:"Fox One",platform:"Fox One"},{id:"kocowa",label:"Kocowa",platform:"Kocowa"}]},
  {label:"Links",options:[{id:"microsoft-invite",label:"Microsoft 365 invitación",platform:"Microsoft 365",kind:"profile"},{id:"gemini-12",label:"Link de Gemini 12 meses",platform:"Link de Gemini 12 meses",months:12},{id:"drive-movies",label:"Link drive con más de 270 películas",platform:"Link drive con más de 270 películas"}]},
];
function selectedPlatform(form: Pick<StockItem,"platform"|"stockKind"|"durationMonths">,options:PlatformOption[]) {
  const key = stockPlatform(form.platform).key;
  const matches = options.filter(option => stockPlatform(option.platform).key === key
    && (!option.kind || option.kind === form.stockKind));
  return (matches.find(option => option.months === (form.durationMonths || 1))
    ?? matches.find(option => option.platform === form.platform)
    ?? matches.find(option => !option.months))?.id ?? "manual";
}

const stockAmount = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format;

const blank = (): StockItem => ({
  durationMonths: 1,
  startsOnSale: true,
  id: "",
  businessId: null,
  platform: "",
  accountType: "Completa",
  stockKind: "complete",
  parentStockId: null,
  username: "",
  password: "",
  profilePin: "",
  profileName: "",
  providerExpiresOn: null,
  panelUrl: "",
  panelUsername: "",
  panelPassword: "",
  provider: "",
  catalogRef: "",
  clientName: "",
  clientWhatsapp: "",
  status: "available",
  acquiredOn: businessToday(),
  deliveredOn: null,
  expiresOn: null,
  notes: "",
  cost: null,
  salePrice: 0,
  relatedOrderId: "",
  renewalStatus: "",
  renewalNotifiedAt: null,
  protectedDeliveryId: "",
  createdAt: "",
  updatedAt: "",
});

const iso = (days: number) => new Date(Date.now() + days * 86400000).toISOString();
const err = (e: unknown) => (e instanceof Error ? e.message : "Ocurrió un error");
const today = () => new Date().toISOString().slice(0, 10);
const download = (name: string, body: string, type = "application/json") => {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([body], { type }));
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};


export function StockManagerDialog({
  embedded = false,
  initialTab = "all",
  initialPlatform,
  autoAdd = false,
  initialEdit,
  initialItems,
  onEditClose,
  initialClient,
  compact = false,
  onDelivered,
  onValidityChanged,
  onShowClosed,
  ownerToken,
  ownerFeatures,
  ownerNoticeTemplates = false,
  demo = false,
  whatsappTemplate = "Hola {cliente}, aquí tienes tu entrega: {link}",
}: {
  embedded?: boolean;
  initialTab?: StockTab;
  initialPlatform?: { key: string; platform: string } | null;
  autoAdd?: boolean;
  initialEdit?: StockItem;
  initialItems?: StockItem[];
  onEditClose?: (saved: boolean) => void;
  initialClient?: {id:string;name:string;whatsapp:string;email?:string;clientReference?:string};
  compact?: boolean;
  onDelivered?: () => void;
  onValidityChanged?: () => void;
  onShowClosed?: () => void;
  ownerToken?: string;
  ownerFeatures?: FeatureMap;
  ownerNoticeTemplates?: boolean;
  demo?: boolean;
  whatsappTemplate?: string;
}) {
  const admin = !ownerToken;
  const [catalogPlatforms,setCatalogPlatforms]=useState<string[]>([]);
  const [addPlatformOpen,setAddPlatformOpen]=useState(false);
  const [platformName,setPlatformName]=useState("");
  const [platformSaving,setPlatformSaving]=useState(false);
  const groups=admin?adminPlatformOptions:platformOptions;
  const baseOptions=groups.flatMap(group=>group.options);
  const customOptions:PlatformOption[]=catalogPlatforms.filter(name=>!baseOptions.some(option=>stockPlatform(option.platform).key===stockPlatform(name).key))
    .map(name=>({id:"catalog-"+platformCatalogKey(name),platform:name,label:name}));
  const availablePlatformOptions=customOptions.length ? [...groups,{label:"Catálogo de plataformas",options:customOptions}] : groups;
  const options:PlatformOption[]=availablePlatformOptions.flatMap(group=>group.options);
  const can = (key: string) => admin || Boolean(ownerFeatures?.[key]);
  const code = getSavedCode();

  const [open, setOpen] = useState(embedded);
  const [busy, setBusy] = useState(false);
  const [deletedStock,setDeletedStock]=useState<Awaited<ReturnType<typeof stockAdminDeletedList>>|null>(null);
  const [items, setItems] = useState<StockItem[]>(() => initialItems || []);
  const [stockTab, setStockTab] = useState<StockTab>(initialTab);
  const [q, setQ] = useState("");
  const [kindFilter,setKindFilter]=useState<"all"|"profile"|"complete">(compact&&!initialClient?"profile":"all");
  const [familyFilter,setFamilyFilter]=useState("");
  const [providerFilter,setProviderFilter]=useState("");
  const [availability,setAvailability]=useState<"all"|"ready"|"incomplete">("all");
  const [dataGap,setDataGap]=useState<StockDataGap>("all");
  const [platformFilter, setPlatformFilter] = useState(initialPlatform);

  const [formOpen, setFormOpen] = useState(autoAdd || Boolean(initialEdit));
  const [bulkMode, setBulkMode] = useState(false);
  const [splitOnSave, setSplitOnSave] = useState(false);
  const [profileCount, setProfileCount] = useState("5");
  const [bulkText, setBulkText] = useState("");
  const [form, setForm] = useState<StockItem>(() => initialEdit || blank());
  const [showPass, setShowPass] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  useEffect(() => {
    if (formOpen) setDatesOpen(form.renewalStatus === "Reposición de proveedor");
  }, [formOpen, form.id, form.renewalStatus]);
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => { if (formOpen) setPanelOpen(false); }, [formOpen, form.id]);
  const formRef = useRef<HTMLDivElement | null>(null);

  const [toolsItem, setToolsItem] = useState<StockItem | null>(null);
  const [moveProfile, setMoveProfile] = useState<StockItem | null>(null);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [verifiedOldAccess, setVerifiedOldAccess] = useState(false);
  const [validityAction, setValidityAction] = useState<{ item: StockItem; kind: "renew" | "release" } | null>(null);
  const [historyItem, setHistoryItem] = useState<StockItem | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);

  const [deliver, setDeliver] = useState<StockItem | null>(null);
  const [deliveryResult, setDeliveryResult] = useState<{link:string; text:string; phone:string; item:StockItem; password:string; ficha:string} | null>(null);
  const [deliverClient, setDeliverClient] = useState("");
  const [registeredClients, setRegisteredClients] = useState<{id:string; name:string; whatsapp:string;email?:string;clientReference?:string;priceTier?:"retail"|"reseller"}[]>([]);
  const [prices,setPrices]=useState<PriceRow[]>([]);
  const [stockProviderNames, setStockProviderNames] = useState<string[]>([]);
  const [providerCredits, setProviderCredits] = useState<Record<string, number>>({});
  const [clientChoice, setClientChoice] = useState("manual");
  const [clientLoadError, setClientLoadError] = useState(false);
  const [clientsLoading, setClientsLoading] = useState(false);
  const deliveryOpen = Boolean(deliver);
  const [deliverWhatsapp, setDeliverWhatsapp] = useState("");
  const [deliverStockExpires, setDeliverStockExpires] = useState("");
  const [serviceMonths, setServiceMonths] = useState(1);
  const deliveryDay = deliver ? businessToday() : "";
  const deliveryExpiry = deliver
    ? deliverStockExpires || customerExpiryAtDelivery(deliveryDay, serviceMonths)
    : "";
  const providerShortfall = providerCoverageEndsEarly(deliver?.providerExpiresOn, deliveryExpiry);
  const [deliverSalePrice, setDeliverSalePrice] = useState("");
  const [receiptAccount, setReceiptAccount] = useState("");
  const [receiptMove, setReceiptMove] = useState("");
  const [receiptMode, setReceiptMode] = useState<"new"|"existing">("new");
  const [receiptAccounts, setReceiptAccounts] = useState<Awaited<ReturnType<typeof financeListAccounts>>>();
  const [receiptMoves, setReceiptMoves] = useState<Awaited<ReturnType<typeof financeRenewalPaymentsLoad>>>();
  const [receiptError, setReceiptError] = useState("");
  const paidDelivery = admin && deliveryOpen && Number(deliverSalePrice) > 0;
  useEffect(() => {
    if (!paidDelivery) return;
    let active = true;
    if (receiptMode==="new") {
      void financeListAccounts({ data:{code} }).then(rows => {
        if (active) {setReceiptAccounts(rows); if(rows.length===1) setReceiptAccount(rows[0].id);}
      }).catch(() => {if(active) setReceiptError("No se pudieron cargar las cuentas de Finanzas.");});
    } else {
      void financeRenewalPaymentsLoad({ data:{code} }).then(rows => {
        if(active) setReceiptMoves(rows);
      }).catch(() => {if(active) setReceiptError("No se pudieron cargar los ingresos existentes.");});
    }
    return () => {active=false;};
  },[code, paidDelivery, receiptMode]);
  const stockOptionsOpen = formOpen || deliveryOpen;
  useEffect(() => {
    if (!admin || !formOpen) return;
    let active = true;
    setAddPlatformOpen(false);
    setPlatformName("");
    void platformCatalogLoad({data:{code}}).then(names=>{if(active)setCatalogPlatforms(names);})
      .catch(()=>{if(active) toast.error("No se pudo consultar el catálogo de plataformas.");});
    return ()=>{active=false;};
  },[admin,code,formOpen]);

  useEffect(() => {
    if (!admin || !stockOptionsOpen) return;
    let active = true;
    void pricingLoad({ data: { code } }).then(rows => {
      if (active) setPrices(rows);
    }).catch(() => {});
    return () => { active = false; };
  }, [admin, stockOptionsOpen, code]);
  useEffect(() => {
    if (!admin || !stockOptionsOpen) return;
    let active = true;
    void opsStockOptions({ data: { code, includeClients: deliveryOpen } }).then(result => {
      if (!active) return;
      if (deliveryOpen) setRegisteredClients(result.clients);
      setProviderCredits(Object.fromEntries(result.providers.map(provider =>
        [provider.title.trim().toLowerCase(), provider.credit])));
      setStockProviderNames([...new Set(result.providers.filter(provider => provider.status === "active")
        .map(provider => provider.title.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")));
    }).catch(() => {
      if (active && deliveryOpen) setClientLoadError(true);
    }).finally(() => {
      if (active && deliveryOpen) setClientsLoading(false);
    });
    return () => { active = false; };
  }, [admin, stockOptionsOpen, deliveryOpen, code]);
  const formPrice=prices.find(row=>row.key===pricingKey(form.platform,form.stockKind,form.durationMonths || 1));
  useEffect(()=>{
    if(!formOpen || form.id || !formPrice)return;
    setForm(current=>({...current,salePrice:formPrice.retailCents!=null?formPrice.retailCents/100:current.salePrice,provider:formPrice.provider||current.provider}));
  },[formOpen,form.id,formPrice]);
  const selectedClient=registeredClients.find(c=>c.id===clientChoice);
  const deliveryPrice=deliver && prices.find(row=>row.key===pricingKey(deliver.platform,deliver.stockKind,deliver.durationMonths || 1));
  useEffect(()=>{
    if(!deliver || !deliveryPrice)return;
    const cents=selectedClient?.priceTier==="reseller"?deliveryPrice.resellerCents:deliveryPrice.retailCents;
    if(cents!=null)setDeliverSalePrice(String(cents/100));
    else if(selectedClient?.priceTier==="reseller")setDeliverSalePrice("");
  },[deliver,deliveryPrice,selectedClient?.priceTier,clientChoice]);
  const deliveryRequestId=useRef("");
  const sending = useRef(false);
  const [protect, setProtect] = useState(true);
  const [accessPassword, setAccessPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [days, setDays] = useState(7);
  const [views, setViews] = useState("0");
  const [message, setMessage] = useState(whatsappTemplate);
  const [deliveryImages, setDeliveryImages] = useState<string[]>([]);
  const [deliveryAttachment, setDeliveryAttachment] = useState<DeliveryAttachment | null>(null);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const next = ownerToken
        ? await stockOwnerList({ data: { token: ownerToken } })
        : await stockAdminList({ data: { code } });
      setItems(next);
    } catch (e) {
      toast.error(err(e));
    } finally {
      setBusy(false);
    }
  }, [ownerToken, code, admin]);

  useEffect(() => {
    if (!open || initialEdit) return;
    if (admin) {
      const saved = localStorage.getItem("ma2-stock-whatsapp-template");
      if (saved) setMessage(saved);
    } else setMessage(whatsappTemplate);
    void load();
  }, [open, load, admin, whatsappTemplate, initialEdit]);

  const daysUntil = (value: string | null) => daysRemaining(value,businessToday());
  const availableIds=useMemo(()=>{const parents=new Set(items.map(x=>x.parentStockId));const byId=new Map(items.map(x=>[x.id,x]));return new Set(items.filter(x=>x.status==="available"&&!x.familyHoldCaseId&&!byId.get(x.parentStockId||"")?.familyHoldCaseId&&!pendingValidation(x.renewalStatus)&&!isStockClosure(x.renewalStatus)&&(!admin || (!isStockClosure(x.renewalStatus)&&x.renewalStatus!=="Pendiente de recuperación"&&!x.supportCaseId))&&x.accountType!=="split_parent"&&!parents.has(x.id)&&(!x.expiresOn||x.expiresOn>=businessToday())&&(!admin || !providerValidity(x,x.parentStockId ? byId.get(x.parentStockId):undefined) || providerValidity(x,x.parentStockId ? byId.get(x.parentStockId):undefined)>=businessToday())&&(Boolean(x.username&&x.password)||isMicrosoftInvitation(x))).map(x=>x.id));},[items,admin]);

  // Converted parents use expired as a non-sellable sentinel, not a validity date.
  const parentIds = useMemo(() => new Set(items.map(x => x.parentStockId).filter(Boolean)), [items]);
  const isContainer = (x: StockItem) => parentIds.has(x.id) || x.accountType === "split_parent";
  const queueState = (x: StockItem) => stockExpiryQueueState(x, Boolean(x.expiresOn && x.expiresOn < businessToday()));
  const isExpired = (x: StockItem) => !isContainer(x) && queueState(x)==="expired";
  const availableUnits=items.filter(x=>x.status==="available"&&!pendingValidation(x.renewalStatus)&&!isStockClosure(x.renewalStatus)&&!isContainer(x)&&!isExpired(x));
  const providers=Array.from(new Set(items.map(x=>x.provider?.trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"es"));
  const dataGapCounts = {
    profileName: items.filter(x=>x.stockKind==="profile"&&!x.profileName?.trim()).length,
    profilePin: items.filter(x=>x.stockKind==="profile"&&!x.profilePin?.trim()).length,
    providerExpiry: items.filter(x=>!isContainer(x)&&!isStockClosure(x.renewalStatus)&&!x.providerExpiresOn).length,
    clientExpiry: items.filter(x=>!isContainer(x)&&!isStockClosure(x.renewalStatus)&&(["assigned","expiring"].includes(x.status)||Boolean(x.clientName||x.deliveredOn))&&!x.expiresOn).length,
  };
  const duplicateCandidates = useMemo(() => admin ? items.filter(item => Boolean(duplicateComplete(items, item))) : [], [items, admin]);
  const needsReview = (x: StockItem) => !isContainer(x) && (queueState(x)==="review" || (admin && queueState(x)==="active" && Boolean(providerValidationStatus(providerValidity(x,items.find(parent=>parent.id===x.parentStockId)),x.providerVerifiedOn,businessToday()))));
  const soldItems = items.filter((x) => !isContainer(x) && x.status !== "available" && x.status !== "review" && !isExpired(x) && !needsReview(x) && !isStockClosure(x.renewalStatus));
  const renewalItems = useMemo(
    () => items.filter((x) => !isContainer(x) && !isExpired(x) && !needsReview(x) && ["assigned", "expiring"].includes(x.status) && !isStockClosure(x.renewalStatus) && x.expiresOn && (daysUntil(x.expiresOn) ?? 999) <= 7),
    [items],
  );
  const expiredCount = items.filter(x => isExpired(x) && !isStockClosure(x.renewalStatus)).length;

  const tabItems = useMemo(() => {
    let base = items.filter(x=>!isContainer(x)&&!isStockClosure(x.renewalStatus));
    if (stockTab === "available") base = base.filter((x) => compact&&!initialClient?x.status==="available"&&!pendingValidation(x.renewalStatus)&&!isStockClosure(x.renewalStatus)&&!isContainer(x)&&!isExpired(x)&&(availability==="all"||(availability==="ready"?availableIds.has(x.id):!availableIds.has(x.id))):admin?availableIds.has(x.id):availableUnits.includes(x));
    if (stockTab === "sold") base = base.filter((x) => !isContainer(x) && x.status !== "available" && x.status !== "review" && !isExpired(x) && !needsReview(x) && !isStockClosure(x.renewalStatus));
    if (stockTab === "review") base = base.filter(needsReview);
    if (stockTab === "expiring")
      base = base.filter((x) => !isContainer(x) && !needsReview(x) && ["assigned", "expiring"].includes(x.status) && x.expiresOn && (daysUntil(x.expiresOn) ?? 999) <= 7 && (daysUntil(x.expiresOn) ?? -1) >= 0);
    if (stockTab === "expired")
      base = base.filter(x => isExpired(x) && !isStockClosure(x.renewalStatus));
    const needle = q.trim().toLowerCase();
    const activeSiblings = new Map<string, number>();
    if (admin && stockTab === "available") {
      for (const item of items) {
        if (item.parentStockId && ["assigned", "expiring"].includes(item.status) && !isExpired(item)) {
          activeSiblings.set(item.parentStockId, (activeSiblings.get(item.parentStockId) ?? 0) + 1);
        }
      }
    }
    return base
      .filter((x) => !platformFilter || stockPlatform(x.platform).key === platformFilter.key)
      .filter(x=>kindFilter==="all"||x.stockKind===kindFilter)
      .filter(x=>!familyFilter||platformFamily(x.platform)===familyFilter)
      .filter(x=>!providerFilter||x.provider?.trim()===providerFilter)
      .filter(x=>{
        if(dataGap==="profile_name") return x.stockKind==="profile"&&!x.profileName?.trim();
        if(dataGap==="profile_pin") return x.stockKind==="profile"&&!x.profilePin?.trim();
        if(dataGap==="acquisition_cost") return !x.parentStockId && x.cost === null;
        if(dataGap==="provider_expiry") return !isContainer(x)&&!x.providerExpiresOn;
        if(dataGap==="client_expiry") return !isContainer(x)&&(["assigned","expiring"].includes(x.status)||Boolean(x.clientName||x.deliveredOn))&&!x.expiresOn;
        return true;
      })
      .filter((x) => !needle || `${x.platform} ${stockPlatform(x.platform).label} ${x.username} ${x.clientName} ${x.clientWhatsapp} ${x.provider||""} ${x.profileName||""} ${x.expiresOn || ""} ${x.providerExpiresOn||""}`.toLowerCase().includes(needle))
      .sort((a, b) => {
        const ad = a.expiresOn ? new Date(a.expiresOn).getTime() : Number.MAX_SAFE_INTEGER;
        const bd = b.expiresOn ? new Date(b.expiresOn).getTime() : Number.MAX_SAFE_INTEGER;
        if (admin && stockTab === "available") {
          const priority = (unit: StockItem) => unit.parentStockId && activeSiblings.has(unit.parentStockId) ? 0 : 1;
          if (priority(a) !== priority(b)) return priority(a) - priority(b);
        }
        if (stockTab === "expired") return (b.expiresOn || "").localeCompare(a.expiresOn || "") || b.createdAt.localeCompare(a.createdAt);
        return stockTab === "expiring" ? ad - bd : b.createdAt.localeCompare(a.createdAt);
      });
  }, [items, stockTab, q, admin, availableIds, platformFilter,kindFilter,familyFilter,providerFilter,availability,dataGap,compact,initialClient]);

  async function persist(item: StockItem, success = "Registro guardado") {
    const saved = ownerToken
      ? await stockOwnerSave({ data: { token: ownerToken, item } })
      : await stockAdminSave({ data: { code: getSavedCode(), item } });
    setItems((current) => (current.some((x) => x.id === saved.id) ? current.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...current]));
    if (success) toast.success(success);
    return saved;
  }

  const calculatedProviderExpiry = !form.id && !form.parentStockId
    ? newStockPurchaseDates(form.acquiredOn, null, form.durationMonths || 1).providerExpiresOn
    : null;
  const providerExpiry = form.providerExpiresOn || calculatedProviderExpiry;
  const providerEndsBeforeCustomer = Boolean(providerExpiry && form.expiresOn
    && form.status !== "available" && providerExpiry < form.expiresOn);

  async function save() {
    if (!form.platform.trim()) return toast.error("Escribe la plataforma");
    if (form.id && !can("stock_edit")) return toast.error("No tienes permiso para editar stock");
    if (!form.id && !can("stock_add")) return toast.error("No tienes permiso para agregar stock");
    const splitting = !bulkMode && form.stockKind === "complete" && form.status === "available" && splitOnSave;
    const count = Number(profileCount);
    if (splitting && (!can("stock_edit") || !can("stock_add"))) return toast.error("Necesitas permiso para agregar y editar stock");
    if (splitting && [form.expiresOn, form.providerExpiresOn || calculatedProviderExpiry].some(date => date && date < businessToday())) {
      return toast.error("Revisa el vencimiento antes de dividir la cuenta: la fecha capturada ya pasó.");
    }
    if (splitting && (!Number.isInteger(count) || count < 1 || count > 10)) return toast.error("Indica entre 1 y 10 perfiles");
    if (!window.confirm(splitting ? `¿Guardar esta cuenta y convertirla en ${count} perfiles?` : "¿Está seguro de guardar estos cambios?")) return;
    setBusy(true);
    try {
      const saved = await persist({ ...form, stockKind: form.stockKind || "complete", accountType: form.id && isContainer(form) ? form.accountType : form.stockKind === "profile" ? "Perfil" : "Completa" }, "");
      // If conversion fails, keep the saved id so retrying cannot insert the complete again.
      setForm(saved);
      if (splitting) await splitAccount(saved.id, count);
      if (splitting || saved.status === "available") setStockTab("available");
      setQ(""); setSplitOnSave(false);
      if (!initialEdit) await load();
      toast.success(splitting ? `${count} perfiles creados` : "Registro guardado");
      setForm(blank());
      setFormOpen(false);
      onEditClose?.(true);
    } catch (e) {
      toast.error(err(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveBulk() {
    if (!can("stock_add")) return toast.error("No tienes permiso para agregar stock");
    if (!form.platform.trim()) return toast.error("Escribe la plataforma del lote");
    const lines = bulkText.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (!lines.length) return toast.error("Agrega al menos una cuenta");
    if (lines.length > 100) return toast.error("Puedes agregar hasta 100 cuentas por lote");
    if (!window.confirm(`¿Está seguro de guardar ${lines.length} registro(s) de stock?`)) return;
    setBusy(true);
    try {
      for (const line of lines) {
        const { username, password, profilePin, profileName } = parseStockBulkLine(line, form.stockKind);
        // En modo lote nunca reutilizar credenciales capturadas previamente en modo individual.
        await persist({ ...form, id: "", stockKind: form.stockKind, accountType: form.stockKind === "profile" ? "Perfil" : "Completa", parentStockId: null, username, password, profilePin, profileName, clientName: "", clientWhatsapp: "", deliveredOn: null, relatedOrderId: "", renewalStatus: "", renewalNotifiedAt: null }, "");
      }
      setStockTab("available"); setQ("");
      setBulkText("");
      setForm(blank());
      setFormOpen(false);
      await load();
      toast.success(`${lines.length} cuenta(s) agregadas al stock`);
    } catch (e) {
      toast.error(err(e));
    } finally {
      setBusy(false);
    }
  }

  async function splitAccount(id: string, count: number) {
    return ownerToken
      ? stockOwnerConvertProfiles({ data: { token: ownerToken, id, count } })
      : stockAdminConvertProfiles({ data: { code: getSavedCode(), id, count } });
  }

  async function convertToProfiles(x: StockItem) {
    if (busy || x.stockKind === "profile" || x.status !== "available" || isContainer(x)) return;
    if ([x.expiresOn, x.providerExpiresOn].some(date => date && date < businessToday())) {
      return toast.error("Revisa el vencimiento antes de dividir la cuenta: la fecha registrada ya pasó.");
    }
    if (!can("stock_edit") || !can("stock_add")) return toast.error("Necesitas permiso para agregar y editar stock");
    const raw = window.prompt("¿Cuántos perfiles quieres sacar de esta cuenta completa?", "5");
    if (raw === null) return;
    const count = Number(raw);
    if (!Number.isInteger(count) || count < 1 || count > 10) return toast.error("Indica entre 1 y 10 perfiles");
    if (!window.confirm(`Se crearán ${count} perfiles y la completa dejará de estar disponible. ¿Continuar?`)) return;
    setBusy(true);
    try {
      await splitAccount(x.id, count);
      await load(); setToolsItem(null); setStockTab("available"); setQ("");
      toast.success(`${count} perfiles creados`);
    } catch(e) { toast.error(err(e)); } finally { setBusy(false); }
  }

  async function revertToComplete(x: StockItem) {
    if (busy) return;
    if (!can("stock_edit")) return toast.error("No tienes permiso para editar stock");
    if (!ownerToken) {
      const root = items.find(item => item.id === (x.parentStockId || x.id));
      if (!root) return toast.error("No se encontró la cuenta original.");
      if (!confirm("¿Confirmas que todos los perfiles están libres y que retiraste los accesos anteriores?")) return;
      setBusy(true);
      try {
        await stockAdminRestoreComplete({ data: {
          code: getSavedCode(), id: root.id, version: root.updatedAt, accessesRemoved: true,
        } });
        await load();
        setToolsItem(null);
        setKindFilter("complete");
        setStockTab("available");
        toast.success("Cuenta recuperada en Completas");
      } catch (error) {
        toast.error(err(error));
      } finally {
        setBusy(false);
      }
      return;
    }
    let plan: ReturnType<typeof stockRevertPlan>;
    try { plan = stockRevertPlan(items, x); } catch(e) { toast.error(err(e)); return; }
    if (plan.children.length && !can("stock_delete")) return toast.error("No tienes permiso para retirar los perfiles derivados");
    const message = plan.children.length ? "Se retirarán los perfiles disponibles y se restaurará la cuenta completa original. ¿Continuar?" : "Este registro pasará de Perfiles a Completas conservando sus datos. ¿Continuar?";
    if (!window.confirm(message)) return;
    setBusy(true);
    try {
      for (const child of plan.children) ownerToken ? await stockOwnerDelete({data:{token:ownerToken,id:child.id}}) : await stockAdminDelete({data:{code:getSavedCode(),id:child.id}});
      await persist(plan.item, ""); await load(); setToolsItem(null); toast.success("Cuenta restaurada en Completas");
    } catch(e) { toast.error(err(e)); } finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (!can("stock_delete")) return toast.error("No tienes permiso para eliminar stock");
    if (!confirm("¿Enviar este registro de stock a la papelera?")) return;
    if (busy) return;
    const deleted = items.find(x => x.id === id);
    setBusy(true);
    try {
      const adminCode = getSavedCode();
      let undoVersionId: string | null = null;
      if (ownerToken) {
        await stockOwnerDelete({ data: { token: ownerToken, id } });
      } else {
        const result = await stockAdminDelete({ data: { code: adminCode, id } });
        undoVersionId = result.undoVersionId || null;
      }
      setItems((p) => p.filter((x) => x.id !== id));
      await load();
      setToolsItem(null);
      setForm(blank()); setSplitOnSave(false);
      const versionId = undoVersionId;
      if (versionId) {
        toast.success("Registro enviado a papelera.", {
          action: { label: "Deshacer", onClick: () => {
            void (async () => {
              try {
                const count = await stockAdminRestoreDeleted({ data: { code: adminCode, id: versionId } });
                await load();
                if (deletedStock !== null) setDeletedStock(await stockAdminDeletedList({ data: { code: adminCode } }));
                toast.success(String(count) + " registro(s) restaurados");
              } catch (error) { toast.error(err(error)); }
            })();
          } },
        });
      } else if (ownerToken && deleted && deleted.status === "available" && can("stock_add")) {
        toast.success("Registro eliminado. Puedes volver a agregarlo.", {
          action: { label: "Agregar de nuevo", onClick: () => {
            setForm({ ...deleted, id: "", status: "available", clientName: "", clientWhatsapp: "", deliveredOn: null, relatedOrderId: "", protectedDeliveryId: "", renewalStatus: "", renewalNotifiedAt: null });
            setBulkMode(false); setSplitOnSave(false); setFormOpen(true);
          } },
        });
      } else {
        toast.success(ownerToken ? "Registro eliminado." : "Registro enviado a papelera. Puedes restaurarlo desde Opciones de inventario.");
      }
    } catch (e) {
      toast.error(err(e));
    } finally { setBusy(false); }
  }

  async function openHistory(item: StockItem) {
    setHistoryItem(item);
    try {
      setHistory(ownerToken ? await stockOwnerHistory({ data: { token: ownerToken, id: item.id } }) : await stockAdminHistory({ data: { code, id: item.id } }));
    } catch (e) {
      toast.error(err(e));
    }
  }

  function exportBackup() {
    if (!can("stock_export")) return toast.error("No tienes permiso para exportar");
    const clean = items.map((x) => ({ ...x, password: can("stock_view_password") ? x.password : "", panelPassword: can("stock_view_password") ? x.panelPassword : "" }));
    download(`ma2-stock-${today()}.json`, JSON.stringify({ kind: "ma2-stock-backup", version: 2, exportedAt: new Date().toISOString(), items: clean }, null, 2));
    toast.success("Respaldo exportado");
  }

  async function copyValue(label: string, value: string) {
    if (!value) return toast.error(`No hay ${label.toLowerCase()} guardado`);
    await copyText(value);
    toast.success(`${label} copiado`);
  }

  async function copyProtectedLink(x: StockItem, withMessage = false) {
    try {
      const result = ownerToken
        ? await stockOwnerProtectedLink({ data: { token: ownerToken, id: x.id } })
        : await stockAdminProtectedLink({ data: { code, id: x.id } });
      const link = `${window.location.origin}/e/${result.id}?t=${encodeURIComponent(result.token)}`;
      const reference=withMessage&&admin?await stockAdminClientReference({data:{code,id:x.id}}):"";
      await copyText(withMessage ? (message || whatsappTemplate).replaceAll("{cliente}", x.clientName || "cliente").replaceAll("{plataforma}", x.platform).replaceAll("{usuario}", x.username).replaceAll("{vigencia}", x.expiresOn || "").replaceAll("{link}", link) + ((message || whatsappTemplate).includes("{link}") ? "" : "\n🔗 " + link)+transferReferenceMessage(reference) : link);
      toast.success(withMessage ? "Mensaje con link copiado" : "Enlace protegido copiado");
    } catch (e) {
      toast.error(err(e));
    }
  }

  async function copyFullAccess(x: StockItem, whatsapp = false) {
    const body = stockCredentialsText(x);
    try {
      await copyText(whatsapp ? async () => {
        const reference = admin ? await stockAdminClientReference({ data: { code, id: x.id } }).catch(() => "") : "";
        return `Hola ${x.clientName || ""}, aquí tienes tu acceso:\n\n${body}${x.expiresOn ? "\n📅 Vence: " + x.expiresOn : ""}` + transferReferenceMessage(reference);
      } : body);
    } catch (cause) {
      toast.error(err(cause));
      return;
    }
    toast.success(whatsapp ? "Mensaje para WhatsApp copiado" : "Acceso completo copiado");
  }

  async function informClient(x: StockItem) {
    const price = x.salePrice ? `$${x.salePrice.toFixed(2)}` : "el precio acordado";
    const template = localStorage.getItem("ma2-renewal-template") || "Hola, [Nombre] 😊 Tu servicio de [Plataforma] vence el [Fecha]. ¿Deseas renovarlo para conservar tu acceso? El costo de renovación es de $[Precio].";
    const text = template
      .replaceAll("[Nombre]", x.clientName || "cliente")
      .replaceAll("[Plataforma]", x.platform)
      .replaceAll("[Fecha]", x.expiresOn || "próximamente")
      .replaceAll("$[Precio]", price)
      .replaceAll("[Precio]", price.replace(/^\$/, ""));
    try {
      const saved = await persist({ ...x, renewalStatus: "Avisado", renewalNotifiedAt: new Date().toISOString() }, "Aviso registrado");
      setToolsItem(saved);
      const digits = x.clientWhatsapp.replace(/\D/g, "");
      if (!digits) {
        await copyText(text);
        toast.success("Mensaje copiado; falta WhatsApp del cliente");
      } else window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(err(e));
    }
  }

  async function setRenewalStatus(x: StockItem, renewalStatus: string) {
    try {
      const saved = await persist({ ...x, renewalStatus, ...(renewalStatus === "Avisado" && { renewalNotifiedAt: new Date().toISOString() }) }, `Renovación: ${renewalStatus}`);
      setToolsItem(saved);
    } catch (e) {
      toast.error(err(e));
    }
  }

  async function saveRenewal(item: StockItem, expiresOn: string, moveId?: string, payment?: RenewalPayment) {
    if (busy) return false;
    setBusy(true);
    try {
      const data = { id: item.id, version: item.updatedAt, expiresOn };
      if (ownerToken) await stockOwnerRenewal({ data: { ...data, token: ownerToken } });
      else await stockAdminRenewal({ data: { ...data, code: getSavedCode(), moveId, payment } });
      await load();
      setToolsItem(null);
      setValidityAction(null);
      setStockTab("sold");
      if (!ownerToken) onValidityChanged?.();
      toast.success("Renovación guardada para el mismo cliente");
      return true;
    } catch (e) {
      toast.error(err(e));
      return false;
    } finally { setBusy(false); }
  }

  function renew(item: StockItem) {
    if (!ownerToken) {
      setToolsItem(null);
      setValidityAction({ item, kind: "renew" });
      return;
    }
    const expiresOn = window.prompt("Nueva fecha de vencimiento (AAAA-MM-DD):", item.expiresOn || "");
    if (expiresOn) void saveRenewal(item, expiresOn);
  }

  async function earlyCancel(x: StockItem) {
    if (busy || !can("stock_edit") || isContainer(x)) return;
    const reason = window.prompt("Motivo de baja anticipada (sin suscripción, cancelación del proveedor, pérdida de acceso u otro):");
    if (!reason?.trim()) return;
    if (!window.confirm("¿Dar de baja esta unidad? Se conservarán las vigencias originales y quedarán registrados el motivo, la fecha y el historial.")) return;
    setBusy(true);
    try {
      const payload={id:x.id,version:x.updatedAt,action:"early_cancel" as const,reason:reason.trim().slice(0,500)};
      const result=ownerToken
        ? await stockOwnerReview({data:{token:ownerToken,...payload}})
        : await stockAdminReview({data:{code:getSavedCode(),...payload}});
      await load(); setToolsItem(null); setStockTab(result.status==="expired"?"expired":"review");
      toast.success("Baja anticipada registrada con motivo, fecha e historial");
    } catch(e) { toast.error(err(e)); } finally { setBusy(false); }
  }

  async function cancelFamily(root: StockItem) {
    if (busy || !admin || !can("stock_edit") || !isContainer(root)) return;
    const children=items.filter(item=>item.parentStockId===root.id);
    if (!children.length) return;
    const reason=window.prompt("Motivo de baja anticipada colectiva para la cuenta y todos sus perfiles:");
    if (!reason?.trim()) return;
    if (!window.confirm(`¿Dar de baja la cuenta principal y sus ${children.length} perfiles? Se conservarán las vigencias originales y el historial registrará motivo y fecha. Motivo: ${reason.trim().slice(0,500)}`)) return;
    setBusy(true);
    try {
      await stockAdminVerifyFamily({data:{code:getSavedCode(),root:root.id,members:[root,...children].map(item=>({id:item.id,version:item.updatedAt})),active:false,reason:reason.trim().slice(0,500),earlyCancellation:true}});
      await load();
      setToolsItem(null); setStockTab("expired");
      toast.success("Baja colectiva registrada con motivo, fecha e historial");
    } catch(e) { toast.error(err(e)); } finally { setBusy(false); }
  }

  function openRelease(item: StockItem) {
    if (ownerToken) return void resolveReview(item, "release");
    const blocked = releaseBlock(item, businessToday());
    if (blocked) return toast.error(blocked);
    setToolsItem(null);
    setValidityAction({ item, kind: "release" });
  }

  async function stillWorking(item: StockItem) {
    if (busy) return;
    setBusy(true);
    try {
      await stockAdminStillWorking({data:{code,id:item.id,version:item.updatedAt}});
      setToolsItem(null);await load();onValidityChanged?.();
      toast.success("Acceso verificado");
    } catch(cause) {toast.error(err(cause));}
    finally{setBusy(false);}
  }

  async function resolveReview(x: StockItem, action: "nonrenewal" | "release" | "expire", expiresOn?: string, accessRecovered?: boolean) {
    if (busy || !can("stock_edit")) return false;
    if (action === "release" && ownerToken) {
      if (!confirm("¿Confirmas que la cuenta funciona y que retiraste el acceso del cliente anterior en la plataforma?")) return false;
      expiresOn = window.prompt("Fecha real de vigencia de la cuenta (AAAA-MM-DD):", x.expiresOn || "") || undefined;
      if (!expiresOn) return false;
    }
    if (action === "expire" && !confirm("¿Confirmas que la cuenta ya no tiene suscripción? Pasará a Vencidas.")) return false;
    setBusy(true);
    try {
      const payload = { id: x.id, version: x.updatedAt, action, expiresOn };
      const decision = { id: x.id, version: x.updatedAt, active: action === "release", expiresOn };
      const result = action === "nonrenewal"
        ? ownerToken ? await stockOwnerReview({ data: { token: ownerToken, ...payload } }) : await stockAdminReview({ data: { code: getSavedCode(), ...payload } })
        : ownerToken ? await stockOwnerVerifyUnit({ data: { token: ownerToken, ...decision } }) : await stockAdminVerifyUnit({ data: { code: getSavedCode(), ...decision, accessRecovered } });
      await load();
      setToolsItem(null);
      setValidityAction(null);
      if (!ownerToken) onValidityChanged?.();
      setStockTab(result.status === "available" ? "available" : result.status === "review" ? "review" : "expired");
      toast.success(result.status === "available" ? "Cuenta disponible para volver a vender" : result.status === "review" ? (isParamountProfile(x) ? "Perfil pendiente de recuperación" : "Cuenta enviada a Validar cuenta") : "Cuenta enviada a Vencidas");
      return true;
    } catch (e) {
      toast.error(err(e));
      return false;
    } finally { setBusy(false); }
  }

  function openManualDelivery(item: StockItem) {
    if (busy || item.status !== "available" || !can("stock_assign") || (admin&&!availableIds.has(item.id))) return;
    setDeliver(item);
    setShowPass(false);
    deliveryRequestId.current=crypto.randomUUID();
    setDeliveryImages([]);
    setDeliveryAttachment(null);
    setDeliverClient(initialClient?.name || "");
    setDeliverWhatsapp(initialClient?.whatsapp || "");
    setClientChoice(initialClient?.id || "manual");
    setRegisteredClients(initialClient ? [initialClient] : []);
    setClientLoadError(false);
    setClientsLoading(admin);
    setReceiptAccount(receiptAccounts?.length===1 ? receiptAccounts[0].id : "");
    setReceiptMove("");setReceiptMode("new");setReceiptError("");
    setDeliverStockExpires("");
    setServiceMonths(item.durationMonths || 1);
    setDeliverSalePrice(item.salePrice ? String(item.salePrice) : "");
    setToolsItem(null);
  }

  async function send() {
    if (!deliver || sending.current) return;
    if (!can("stock_assign")) return toast.error("No tienes permiso para entregar stock");
    if (!validWhatsApp(deliverWhatsapp)) return toast.error("Escribe un número de WhatsApp válido con lada");
    if (!admin && protect && (accessPassword.length < 4 || accessPassword !== confirmPassword)) return toast.error("Revisa la contraseña de protección");
    const incomplete = !validFullName(deliverClient);
    if (admin && (clientChoice === "manual" || !deliverClient.trim())) return toast.error("Selecciona o agrega un cliente.");
    if (!admin && incomplete && !confirm("Faltan datos del cliente (nombre completo). ¿Confirmas que deseas guardar la asignación con los datos disponibles?")) return;
    if(admin){const price=Number(deliverSalePrice);if(!deliverSalePrice.trim()||!Number.isFinite(price)||price<0)return toast.error("Escribe un precio de venta válido.");}
    const receipt = paidDelivery ? receiptMode==="new"
      ? {kind:"new" as const,account:receiptAccount} : {kind:"existing" as const,moveId:receiptMove} : undefined;
    if (receipt && !(receipt.kind==="new" ? receipt.account : receipt.moveId))
      return toast.error("Selecciona la cuenta receptora o el ingreso ya registrado.");
    sending.current = true;
    const whatsapp = admin && !demo && can("stock_view_password") ? window.open("about:blank", "_blank") : null;
    if (whatsapp) whatsapp.opener = null;
    setBusy(true);
    try {
      const payload = {
        itemId: deliver.id, deferDocument: admin, clientId: admin && clientChoice !== "manual" ? clientChoice : undefined, clientName: deliverClient.trim() || (admin ? "" : phoneNumber(deliverWhatsapp)), clientWhatsapp: phoneNumber(deliverWhatsapp), acceptIncomplete: incomplete,
        stockExpiresOn: deliverStockExpires || null, salePrice: Number(deliverSalePrice) || 0,
        relatedOrderId: "", accessPassword: protect ? accessPassword : "",
        expiresAt: iso(Math.max(1, days)), maxViews: Number(views) > 0 ? Number(views) : null, notes: deliver.notes, attachment: deliveryAttachment, images: deliveryImages,
      };
      const res = ownerToken ? await stockOwnerDeliver({ data: { token: ownerToken, ...payload } }) : await stockAdminDeliver({
        data: { code, ...payload, requestId: deliveryRequestId.current, receipt, clientMonths: serviceMonths },
      });
      if ("completionError" in res && res.completionError) {
        toast.warning(String(res.completionError));
        whatsapp?.close();
        return;
      }
      if (admin) {
        const text = "shareText" in res ? String(res.shareText || "") : stockCredentialsText(deliver);
        const phone = phoneNumber(res.whatsapp || deliverWhatsapp);
        setDeliver(null);
        toast.success("Entrega registrada");
        const url = credentialsWhatsAppUrl(phone, text);
        let opened = false;
        if (whatsapp && !whatsapp.closed && url) {
          try { whatsapp.location.replace(url); opened = true; }
          catch { whatsapp.close(); }
        } else whatsapp?.close();
        if (!opened && !onDelivered && !demo && can("stock_view_password")) {
          setDeliveryResult({link:"", text, phone, item:deliver, password:"", ficha:""});
        }
        if (onDelivered) onDelivered();
        else await load();
        return;
      }
      const link = `${window.location.origin}/e/${res.id}?t=${encodeURIComponent(res.token)}`;
      const ficha = renderDeliveryFicha(getPrimaryFichaTemplate(), { platform: deliver.platform, username: isMicrosoftInvitation(deliver)?"":deliver.username, password: deliver.password, profilePin: deliver.profilePin, panelUrl: isMicrosoftInvitation(deliver)?deliver.username:"" });
      if (ficha) { toast.success("Ficha de entrega preparada"); }
      const reference="clientReference" in res?String(res.clientReference||""):"";
      const platformText = (message || whatsappTemplate)
        .replaceAll("{cliente}", res.client || deliverClient || "cliente").replaceAll("{plataforma}", deliver.platform)
        .replaceAll("{usuario}", deliver.username).replaceAll("{vigencia}", `${days} día(s)`).replaceAll("{link}", link)+transferReferenceMessage(reference);
      setDeliveryResult({ link, text: platformText, phone: deliverWhatsapp.replace(/\D/g, ""), item: deliver, password: protect ? accessPassword : "", ficha: ficha || "" });
      toast.success("Entrega registrada");
      setDeliver(null); setAccessPassword(""); setConfirmPassword(""); setDeliverSalePrice(""); setDeliveryAttachment(null); setProtect(true);
      await load();
    } catch (e) {
      whatsapp?.close();
      toast.error(err(e));
    } finally { sending.current = false; setBusy(false); }
  }

  const statusDot = (x: StockItem) => {
    if (isExpired(x)) return "bg-red-500";
    if (isContainer(x)) return "bg-sky-500";
    if (x.status === "review") return "bg-amber-500";
    const d = daysUntil(x.expiresOn);
    if (x.status !== "available" && d !== null && d <= 1) return "bg-red-500";
    if (x.status !== "available" && d !== null && d <= 3) return "bg-orange-500";
    if (x.status !== "available" && d !== null && d <= 7) return "bg-amber-400";
    if (x.status === "available") return "bg-emerald-500";
    if (x.status === "expired") return "bg-red-500";
    if (x.status === "client_replacement" || x.status === "provider_replacement") return "bg-red-500";
    return "bg-sky-500";
  };

  const countTab = (tab: StockTab) => {
    if (tab === "all") return items.filter(x=>!isContainer(x)&&!isStockClosure(x.renewalStatus)).length;
    if (tab === "available") return admin?availableIds.size:availableUnits.length;
    if (tab === "sold") return soldItems.length;
    if (tab === "expiring") return renewalItems.filter((x) => (daysUntil(x.expiresOn) ?? -1) >= 0).length;
    if (tab === "review") return items.filter(needsReview).length;
    return expiredCount;
  };

  const suggestedCost = formPrice?.costCents == null ? null : formPrice.costCents / 100;
  const stockPresentation = (
    <div><Label>{admin ? "Presentación" : "Tipo de servicio"}</Label>{form.id&&isContainer(form)?<p className="rounded-lg border bg-muted/30 p-2 text-sm">Cuenta principal · Perfiles</p>:<Select value={splitOnSave?"split":form.stockKind} disabled={Boolean(form.id)} onValueChange={v=>{setSplitOnSave(v==="split");if(v==="split")setBulkMode(false);setForm({...form,stockKind:v==="profile"?"profile":"complete",accountType:v==="profile"?"Perfil":"Completa"});}}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="complete">Cuenta completa</SelectItem>{!bulkMode&&can("stock_edit")&&can("stock_add")&&<SelectItem value="split">Cuenta completa para dividir en perfiles</SelectItem>}<SelectItem value="profile">Perfil individual</SelectItem></SelectContent></Select>}</div>
  );
  const additionalStockFields = (<>
              {!isContainer(form)&&<div><Label>Precio de venta</Label><Input type="number" min={0} step="0.01" value={form.salePrice || ""} onChange={(e) => setForm({ ...form, salePrice: Number(e.target.value) || 0 })} /></div>}
              {admin&&!isContainer(form)&&formPrice&&<p className="col-span-2 text-xs text-muted-foreground">Tarifas guardadas · Público: {formPrice.retailCents==null?"Sin precio":`$${formPrice.retailCents/100}`} · Revendedor: {formPrice.resellerCents==null?"Sin precio":`$${formPrice.resellerCents/100}`}</p>}
              {form.id && !isContainer(form) && form.status !== "available" ? <><div><Label>Cliente</Label><Input value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} /></div><div><Label>WhatsApp</Label><Input value={form.clientWhatsapp} onChange={(e) => setForm({ ...form, clientWhatsapp: e.target.value })} /></div><div><Label>Pedido relacionado</Label><Input value={form.relatedOrderId} onChange={(e) => setForm({ ...form, relatedOrderId: e.target.value })} /></div></> : null}
  </>);
  const stockDateFields = (
                <div className="seller-disclosure-body grid grid-cols-2 gap-2">
                  <label className="seller-field min-w-0">Fecha de compra
                    <Input id="stock-acquired" className="seller-date-field" type="date" value={form.acquiredOn || ""}
                      onChange={event => setForm(current => ({ ...current, acquiredOn: event.target.value || null }))} />
                  </label>
                  <label className="seller-field min-w-0">Vencimiento del proveedor
                    <Input id="stock-provider-expires" className="seller-date-field" type="date" value={form.providerExpiresOn || calculatedProviderExpiry || ""}
                      onChange={event => setForm(current => ({ ...current, providerExpiresOn: event.target.value || null }))} />
                  </label>
                  {calculatedProviderExpiry && form.providerExpiresOn && <Button size="sm" type="button" variant="ghost"
                    className="col-span-2 justify-self-start px-1" onClick={() => setForm(current => ({ ...current, providerExpiresOn: null }))}>
                    Volver a la fecha calculada
                  </Button>}
                  {form.id && <label className="seller-field col-span-2 min-w-0">
                    {isContainer(form) ? "Vigencia base de perfiles" : form.status === "available" ? "Vigencia base de inventario" : "Vencimiento del cliente"}
                    <Input id="stock-base-expires" className="seller-date-field" type="date" value={form.expiresOn || ""}
                      onChange={event => setForm(current => ({ ...current, expiresOn: event.target.value || null }))} />
                  </label>}
                  {form.id && <label className="col-span-2 flex items-center justify-between gap-2 text-xs">
                    Contar la vigencia desde la venta
                    <Switch checked={form.startsOnSale !== false} onCheckedChange={value => setForm(current => ({ ...current, startsOnSale: value }))} />
                  </label>}
                </div>
  );
  const editor = <Dialog open={formOpen} onOpenChange={(value) => { setFormOpen(value); if (!value) { setForm(blank()); setBulkMode(false); setSplitOnSave(false); onEditClose?.(false); } }}>
          <DialogContent className="ma2-stock-editor max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-2xl gap-3 overflow-x-hidden overflow-y-auto rounded-2xl bg-card p-3 sm:p-5">
            <DialogHeader className="ma2-stock-band pr-10 text-left"><DialogTitle className="flex items-center gap-2"><Boxes className="size-4 shrink-0" aria-hidden="true" />{form.parentStockId?"Editar perfil":form.id ? "Editar cuenta" : "Nueva cuenta en Stock"}</DialogTitle><DialogDescription>{form.id ? (isContainer(form)?"Los datos compartidos se actualizan en sus perfiles.":"Edita los datos del registro.") : "Registra una cuenta para tu inventario."}</DialogDescription></DialogHeader>
            {!form.id && (
              <div className={admin ? "grid grid-cols-2 gap-1.5" : "flex gap-2"} role="group" aria-label="Modalidad">
                <Button type="button" size="sm" variant={!bulkMode ? "default" : "outline"} aria-pressed={!bulkMode}
                  onClick={() => { setBulkMode(false); setBulkText(""); }}>{admin ? "Individual" : "Agregar individual"}</Button>
                <Button type="button" size="sm" variant={bulkMode ? "default" : "outline"} aria-pressed={bulkMode}
                  onClick={() => { setBulkMode(true); setSplitOnSave(false); setForm(current => ({ ...current, username: "", password: "", profilePin: "" })); }}>
                  {admin ? "Lotes" : "Agregar por lote"}
                </Button>
              </div>
            )}
            {form.renewalStatus === "Reposición de proveedor" && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Actualiza los datos de la cuenta que te dio el proveedor. Se conserva la fecha de vencimiento del cliente. Registra la vigencia nueva del proveedor abajo.</p>}
            {form.parentStockId?<div ref={formRef} className="grid gap-3 sm:grid-cols-2"><p className="sm:col-span-2 text-xs text-muted-foreground">El correo, contraseña, proveedor y panel se editan desde la cuenta principal.</p><div><Label>Nombre del perfil</Label><Input value={form.profileName||""} onChange={e=>setForm({...form,profileName:e.target.value})}/></div><div><Label>PIN del perfil</Label><Input value={form.profilePin} onChange={e=>setForm({...form,profilePin:e.target.value})}/></div><div><Label>Vigencia del perfil</Label><Input type="date" value={form.expiresOn||""} onChange={e=>setForm({...form,expiresOn:e.target.value||null})}/></div><div><Label>Precio de venta</Label><Input type="number" min={0} step="0.01" value={form.salePrice||""} onChange={e=>setForm({...form,salePrice:Number(e.target.value)||0})}/></div>{form.clientName&&<p className="sm:col-span-2 text-sm">Cliente: {form.clientName}</p>}</div>:<div ref={formRef} className="grid min-w-0 grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <Label htmlFor="stock-platform-plan">{admin ? "Plataforma" : "Plataforma y plan"}</Label>
                <Select value={form.platform ? selectedPlatform(form,options) : ""} onValueChange={value=>{
                  if (value==="add-platform") {setAddPlatformOpen(true);return;}
                  setAddPlatformOpen(false);
                  const option = options.find(item=>item.id===value);
                  setForm(current=>{
                  if (!option) return {...current,platform:""};
                  const stockKind = current.id || splitOnSave ? current.stockKind : option.kind || (admin ? "complete" : current.stockKind);
                  return {...current,platform:option.platform,durationMonths:option.months||current.durationMonths,
                    stockKind,accountType: stockKind===current.stockKind ? current.accountType : stockKind==="profile"?"Perfil":"Completa"};
                  });
                }}>
                  <SelectTrigger id="stock-platform-plan"><SelectValue placeholder="Seleccionar plataforma" /></SelectTrigger>
                  <SelectContent>
                    {availablePlatformOptions.map(group=><SelectGroup key={group.label}>
                      <SelectLabel>{group.label}</SelectLabel>
                      {group.options.map(option=><SelectItem key={option.id} value={option.id}
                        disabled={Boolean(form.id && option.kind && option.kind!==form.stockKind)}>{option.label}</SelectItem>)}
                    </SelectGroup>)}
                    {(!admin || form.id) && <SelectItem value="manual">{admin ? "Nombre registrado" : "Otra plataforma (manual)"}</SelectItem>}
                    <SelectItem value="add-platform" disabled={!admin}>Agregar plataforma</SelectItem>
                  </SelectContent>
                </Select>
                {selectedPlatform(form,options)==="manual" && (!admin || form.id) && <Input className="mt-2" value={form.platform}
                  onChange={e=>setForm({...form,platform:e.target.value})} placeholder="Nombre exacto del servicio" />}
                {admin && addPlatformOpen && <div className="mt-2 grid gap-2 rounded-lg border p-2">
                  <Input value={platformName} onChange={event=>setPlatformName(event.target.value)} maxLength={100} placeholder="Nombre de la plataforma" />
                  <Button type="button" className="min-h-11" disabled={platformSaving || platformName.trim().length<2} onClick={async()=>{
                    setPlatformSaving(true);
                    try {
                      const name=await platformCatalogAdd({data:{code,name:platformName}});
                      setCatalogPlatforms(current=>current.includes(name)?current:[...current,name]);
                      setForm(current=>{
                        const equivalent=baseOptions.find(option=>platformCatalogKey(option.platform)===platformCatalogKey(name)
                          && (!option.kind || option.kind===current.stockKind)
                          && (!option.months || option.months===(current.durationMonths||1)));
                        return {...current,platform:equivalent?.platform || name};
                      });
                      setPlatformName("");setAddPlatformOpen(false);
                    } catch(cause){toast.error(err(cause));}
                    finally{setPlatformSaving(false);}
                  }}>Guardar plataforma</Button>
                </div>}
              </div>
              {admin && <div className="min-w-0">
                <Label htmlFor="stock-duration">Duración del proveedor</Label>
                <Select value={String(form.durationMonths || 1)} onValueChange={months => setForm(current => ({ ...current, durationMonths: Number(months) }))}>
                  <SelectTrigger id="stock-duration"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Array.from(new Set([1, 2, 3, 6, 12, form.durationMonths || 1])).sort((a, b) => a - b).map(months => (
                      <SelectItem key={months} value={String(months)}>{months} {months === 1 ? "mes" : "meses"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>}
              {!admin && stockPresentation}
              {!admin && !form.id && <p className="col-span-2 flex items-center gap-2 text-xs text-muted-foreground">
                Estado <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium text-foreground">
                  <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" /> Disponible
                </span>
              </p>}
              {(!bulkMode || admin) && (
                <div className="ma2-stock-band col-span-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <KeyRound className="size-4 shrink-0" aria-hidden="true" /> Datos de la cuenta
                  </h3>
                </div>
              )}
              {!bulkMode ? <div><Label>{isMicrosoftProduct(form.platform)?"Link de invitación":"Usuario / correo"}</Label><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></div> : null}
              {!bulkMode && (!isMicrosoftProduct(form.platform)||Boolean(form.password)) ? <div><Label>Contraseña</Label><div className="relative"><Input type={showPass && can("stock_view_password") ? "text" : "password"} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="pr-10" /><Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1/2 size-8 -translate-y-1/2" onClick={() => setShowPass((v) => !v)}>{showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button></div></div> : null}
              {admin ? (
              <div className="col-span-2 space-y-2">
                <Button type="button" variant="outline" className="w-full justify-between" aria-expanded={panelOpen}
                  onClick={() => setPanelOpen(value => !value)}>
                  Datos del panel <ChevronDown className={panelOpen ? "size-4 rotate-180" : "size-4"} aria-hidden="true" />
                </Button>
                {panelOpen && <div className="grid gap-2 rounded-xl border p-2">
                  <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 text-sm font-medium">
                    Link <Input value={form.panelUrl} onChange={event => setForm({ ...form, panelUrl: event.target.value })} />
                  </label>
                  <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 text-sm font-medium">
                    Usuario <Input value={form.panelUsername} onChange={event => setForm({ ...form, panelUsername: event.target.value })} />
                  </label>
                  <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 text-sm font-medium">
                    Contraseña <Input type={showPass && can("stock_view_password") ? "text" : "password"}
                      value={form.panelPassword} onChange={event => setForm({ ...form, panelPassword: event.target.value })} />
                  </label>
                </div>}
              </div>
              ) : (
                <div className="col-span-2 space-y-3"><Button type="button" variant="outline" className="w-full justify-between" aria-expanded={panelOpen} onClick={() => setPanelOpen(v => !v)}><span>Datos del panel</span><span>{panelOpen ? "⌃" : "⌄"}</span></Button>{panelOpen ? <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-3"><div><Label>🔗 Link</Label><Input value={form.panelUrl} onChange={(e) => setForm({ ...form, panelUrl: e.target.value })} /></div><div><Label>👤 Usuario</Label><Input value={form.panelUsername} onChange={(e) => setForm({ ...form, panelUsername: e.target.value })} /></div><div><Label>🔑 Contraseña</Label><Input type={showPass && can("stock_view_password") ? "text" : "password"} value={form.panelPassword} onChange={(e) => setForm({ ...form, panelPassword: e.target.value })} /></div></div> : null}</div>
              )}
              {!bulkMode && form.stockKind==="profile" && !isContainer(form) ? <><div><Label>Nombre del perfil</Label><Input value={form.profileName||""} placeholder="Ej. Perfil 1" onChange={(e) => setForm({ ...form, profileName: e.target.value })} /></div><div><Label>PIN del perfil</Label><Input value={form.profilePin} onChange={(e) => setForm({ ...form, profilePin: e.target.value })} /></div></> : null}
              {!admin && <h3 className="ma2-stock-band col-span-2 flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="size-4" aria-hidden="true" /> Vigencias y fechas
              </h3>}
              <div className={admin ? "col-span-2 flex items-center justify-between gap-2 px-1 text-sm" : "min-w-0 rounded-lg border px-2 py-1.5 text-xs"}>
                <p className="font-medium">Fecha de compra{admin && <span className="block text-xs text-muted-foreground">Monterrey</span>}</p>
                <p className="text-sm font-semibold">{deliveryDateLabel(form.acquiredOn) || "Sin fecha"}</p>
                {!admin && <p className="text-muted-foreground">Monterrey</p>}
              </div>
              {(!admin || form.status !== "available") && <div className={admin ? "col-span-2 min-w-0 rounded-lg border px-2 py-1.5 text-xs" : "min-w-0 rounded-lg border px-2 py-1.5 text-xs"}>
                <p className="font-medium">Vencimiento del cliente</p>
                <p className="text-sm font-semibold">{form.status === "available" ? "Se calcula al entregar" : deliveryDateLabel(form.expiresOn) || "Sin fecha"}</p>
              </div>}
              {!admin && <fieldset className="col-span-2 min-w-0">
                <legend className="mb-1 flex items-center gap-1.5 text-xs font-medium">
                  <Clock3 className="size-3.5 text-primary" aria-hidden="true" /> Duración
                </legend>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 6, 12].map(months => {
                    const selected = (form.durationMonths || 1) === months;
                    return <Button key={months} type="button" size="sm" aria-pressed={selected}
                      variant={selected ? "default" : "outline"} className="h-auto min-w-0 whitespace-normal px-1 py-1.5 text-xs leading-tight"
                      onClick={() => setForm(current => ({ ...current, durationMonths: months }))}>
                      {months === 12 ? "1 año" : `${months} ${months === 1 ? "mes" : "meses"}`}
                    </Button>;
                  })}
                </div>
              </fieldset>}
              <div className="ma2-stock-provider col-span-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg px-2.5 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold"><CalendarDays className="size-3.5" aria-hidden="true" /> Vencimiento del proveedor</span>
                <span className="font-semibold">{deliveryDateLabel(providerExpiry) || "Sin fecha"}</span>
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {providerExpiry && <span>{form.id ? "Registrado" : form.providerExpiresOn ? "Manual" : "Automático"}</span>}
                  {admin && <Button type="button" size="icon" variant="outline" className="size-8 shrink-0"
                    aria-label="Ajustar fechas" aria-expanded={datesOpen} aria-controls="ma2-stock-date-settings"
                    onClick={() => setDatesOpen(value => !value)}>
                    <Settings className="size-4" aria-hidden="true" />
                  </Button>}
                </div>
              </div>
              {providerEndsBeforeCustomer && <p role="status" className="col-span-2 flex gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" /> El proveedor vence antes que la vigencia del cliente.
              </p>}
              {admin ? (
                <div id="ma2-stock-date-settings" className="col-span-2 min-w-0 rounded-xl border px-2" hidden={!datesOpen}>
                  {stockDateFields}
                </div>
              ) : (
                <details className="seller-disclosure col-span-2 min-w-0" open={form.renewalStatus === "Reposición de proveedor" ? true : undefined}>
                  <summary className="ma2-stock-band"><Settings2 className="size-4 text-primary" aria-hidden="true" /> Ajustar fechas <span className="text-xs text-muted-foreground">Opcional</span></summary>
                  {stockDateFields}
                </details>
              )}
              {!admin && <h3 className="ma2-stock-band col-span-2 flex items-center gap-2 text-sm font-semibold">
                <Coins className="size-4" aria-hidden="true" /> Compra y precio
              </h3>}
              <div className="min-w-0 space-y-1">
                <Label htmlFor="stock-acquisition-cost">Costo de adquisición</Label>
                <Input id="stock-acquisition-cost" type="number" inputMode="decimal" min={0} step="0.01"
                  value={form.cost ?? ""} placeholder="Sin capturar" aria-describedby="stock-cost-status"
                  onChange={(event) => {
                    const cost = event.currentTarget.valueAsNumber;
                    setForm(current => ({ ...current, cost: Number.isFinite(cost) ? cost : null }));
                  }} />
                <p id="stock-cost-status" className={form.cost === null ? "text-xs text-muted-foreground" : "text-xs font-medium text-primary"}>
                  {form.cost === null ? "Costo pendiente de captura. Escribe 0 si la cuenta no tuvo costo."
                    : form.cost === 0 ? "Costo registrado: $0.00" : "Costo capturado"}
                </p>
                {!form.id && form.cost === null && suggestedCost !== null && (
                  <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal py-1"
                    onClick={() => setForm(current => ({ ...current, cost: suggestedCost }))}>
                    Usar costo de catálogo · ${suggestedCost.toFixed(2)}
                  </Button>
                )}
              </div>
              <div className="min-w-0 space-y-1"><Label htmlFor="stock-origin">{admin ? "Proveedor" : "Origen de adquisición"}</Label>
                <Input id="stock-origin" list={admin ? "ma2-stock-provider-names" : undefined}
                  placeholder="Proveedor o creación propia" value={form.provider} onChange={event => setForm({ ...form, provider: event.target.value })} />
                {admin && <datalist id="ma2-stock-provider-names">
                  <option value="Creación propia" />
                  {stockProviderNames.filter(name => name.toLowerCase() !== "creación propia").map(name => <option key={name} value={name} />)}
                </datalist>}
                {providerCredits[form.provider.trim().toLowerCase()] > 0 &&
                  <p className="mt-1 text-xs text-muted-foreground">Saldo a favor registrado: ${providerCredits[form.provider.trim().toLowerCase()].toFixed(2)} MXN</p>}
                <p className="text-xs text-muted-foreground">Opcional</p>
              </div>
              {(!admin || form.id) && additionalStockFields}
              {bulkMode ? <div className="col-span-2"><Label>Cuentas del lote</Label><Textarea rows={7} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'correo1@ejemplo.com | contraseña1 | PIN1 | Perfil 1\ncorreo2@ejemplo.com | contraseña2 | PIN2 | Perfil 2'} /><p className="mt-1 text-[11px] text-muted-foreground">Una cuenta por renglón: correo/usuario | contraseña | PIN | nombre del perfil. El cuarto campo se guarda por separado al agregar Perfiles; en Completas se ignora.</p></div> : null}
            </div>}
            {!bulkMode && form.stockKind === "complete" && form.status === "available" && can("stock_add") && can("stock_edit") && splitOnSave ? (
              <div className="space-y-3 rounded-xl border p-3">
                {splitOnSave ? <div><Label>Cantidad de perfiles (1 a 10)</Label><Input type="number" min={1} max={10} step={1} value={profileCount} onChange={e => setProfileCount(e.target.value)} /><p className="mt-2 text-xs text-muted-foreground">Los perfiles conservarán el correo, contraseña, panel y vigencia. La completa quedará fuera de Disponibles.</p></div> : null}
              </div>
            ) : null}
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2">
              <Button variant="outline" onClick={() => { setFormOpen(false); onEditClose?.(false); }}>Cancelar</Button>
              <Button className="h-auto min-h-9 whitespace-normal px-2" onClick={() => void (bulkMode ? saveBulk() : save())} disabled={busy}>
                <Save className="size-4" aria-hidden="true" />
                {!bulkMode && form.stockKind === "complete" && splitOnSave ? "Guardar y dividir" : form.id ? "Guardar cambios" : bulkMode ? "Agregar lote" : "Guardar en Stock"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>;
  if (initialEdit) return editor;

  return (
    <ToolFrame embedded={embedded} open={open} onOpenChange={setOpen} trigger={<Button variant="outline" size="sm" className="rounded-xl"><Warehouse className="mr-1.5 size-4" />Gestor</Button>} className="max-h-[94vh] w-[calc(100vw-0.75rem)] max-w-6xl overflow-y-auto rounded-3xl">
        {!embedded && <DialogHeader>
          <DialogTitle>Inventario</DialogTitle>
          <DialogDescription className="sr-only">Cuentas y perfiles del inventario.</DialogDescription>
        </DialogHeader>}
        {initialClient && <p className="text-sm font-semibold">Asignar cuenta a {initialClient.name}</p>}
        <div className="flex items-center gap-1.5">
          <Input className="h-10 min-w-0 flex-1" value={q} onChange={(event) => setQ(event.target.value)}
            aria-label="Buscar en inventario" placeholder="Buscar…" />
          {can("stock_add") && <Button size="sm" className="h-10 shrink-0 gap-1 px-2.5" aria-label="Agregar stock" onClick={() => {
            setForm(blank()); setSplitOnSave(false); setBulkMode(false); setFormOpen(true);
          }}><Plus className="size-4" /><span>Agregar<span className="hidden sm:inline"> stock</span></span></Button>}
          {compact&&<InventoryFilterMenu count={Number(Boolean(platformFilter))+Number(Boolean(familyFilter))+Number(Boolean(initialClient)&&kindFilter!=="all")+Number(availability!=="all")+Number(!initialClient&&stockTab!=="available")+Number(Boolean(providerFilter))+Number(dataGap!=="all")} onClear={()=>{setPlatformFilter(null);setFamilyFilter("");setKindFilter(compact&&!initialClient?kindFilter:"all");setAvailability("all");setProviderFilter("");setDataGap("all");setStockTab("available");}}>
            {platformFilter&&<div className="flex items-center justify-between gap-1 text-xs"><span>{platformFilter.platform}</span><Button size="sm" variant="ghost" onClick={()=>setPlatformFilter(null)}>Quitar</Button></div>}
            <label className="grid gap-1.5 text-xs font-medium"><span>Plataforma</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={familyFilter} onChange={e=>setFamilyFilter(e.target.value)}><option value="">Todas</option>{groupPlatforms(items,x=>x.platform).sort((a,b)=>a.name.localeCompare(b.name,"es")).map(group=><option key={group.name}>{group.name}</option>)}</select></label>
            {initialClient&&<label className="grid gap-1.5 text-xs font-medium"><span>Tipo de cuenta</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={kindFilter} onChange={e=>setKindFilter(e.target.value as typeof kindFilter)}><option value="all">Todos</option><option value="profile">Perfiles</option><option value="complete">Cuentas completas</option></select></label>}
            <label className="grid gap-1.5 text-xs font-medium"><span>Proveedor</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={providerFilter} onChange={e=>setProviderFilter(e.target.value)}><option value="">Todos</option>{providers.map(provider=><option key={provider} value={provider}>{provider}</option>)}</select></label>
            {admin&&!initialClient&&<label className="grid gap-1.5 text-xs font-medium"><span>Datos pendientes</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={dataGap} onChange={e=>{
              const next=e.target.value as StockDataGap; setDataGap(next); setStockTab(next==="all"?"available":"all");
              setKindFilter(next==="profile_name"||next==="profile_pin"?"profile":"all");
            }}><option value="all">Todos</option><option value="acquisition_cost">Sin costo capturado</option><option value="profile_name">Perfiles sin nombre ({dataGapCounts.profileName})</option><option value="profile_pin">Perfiles sin PIN ({dataGapCounts.profilePin})</option><option value="provider_expiry">Sin vigencia del proveedor ({dataGapCounts.providerExpiry})</option><option value="client_expiry">Asignadas sin vigencia del cliente ({dataGapCounts.clientExpiry})</option></select></label>}
            {!initialClient&&<label className="grid gap-1.5 text-xs font-medium"><span>Estado del inventario</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={stockTab} onChange={e=>{setStockTab(e.target.value as StockTab);setAvailability("all");}}><option value="available">Disponibles</option><option value="all">Todos</option><option value="sold">Vendidas</option><option value="expiring">Por vencer</option><option value="review">Validar cuenta</option><option value="expired">Vencidas / bajas</option></select></label>}
            {!initialClient&&<label className="grid gap-1.5 text-xs font-medium"><span>Disponibilidad</span><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={availability} onChange={e=>setAvailability(e.target.value as typeof availability)}><option value="all">Todas</option><option value="ready">Listas para vender</option><option value="incomplete">Datos incompletos</option></select></label>}
          </InventoryFilterMenu>}
          <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label="Opciones de inventario" title="Opciones de inventario"><Settings className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-56 rounded-xl">
            <DropdownMenuItem disabled={busy} onSelect={()=>void load()}><RefreshCw/>Actualizar</DropdownMenuItem>
            {onShowClosed&&<DropdownMenuItem onSelect={onShowClosed}><History/>Historial de bajas</DropdownMenuItem>}
            {can("stock_export")&&<DropdownMenuItem onSelect={exportBackup}><Download/>Exportar respaldo</DropdownMenuItem>}
            {admin&&<DropdownMenuItem disabled={busy} onSelect={async()=>{try{setDeletedStock(await stockAdminDeletedList({data:{code:getSavedCode()}}));}catch(error){toast.error(err(error));}}}><History/>Papelera de inventario</DropdownMenuItem>}
          </DropdownMenuContent></DropdownMenu>
        </div>
        {platformFilter && !compact && <div className="flex flex-wrap items-center gap-2">
          <span className="seller-badge">{platformFilter.platform}</span>
          <Button size="sm" variant="ghost" onClick={() => setPlatformFilter(null)}>Quitar filtro</Button>
        </div>}
        {compact&&!initialClient&&<div className="grid grid-cols-2 gap-2" aria-label="Tipo de inventario">
          {(["profile","complete"] as const).map(kind=><Button key={kind} type="button" variant={kindFilter===kind?"default":"outline"} aria-pressed={kindFilter===kind} className="h-auto min-h-12 whitespace-normal px-2 py-2 text-sm" onClick={()=>{setKindFilter(kind);setDataGap("all");setStockTab("available");setFamilyFilter("");setPlatformFilter(null);}}>{kind==="profile"?"Perfiles":"Completas"}</Button>)}
        </div>}
        {compact&&<p className="text-xs text-muted-foreground">{availableUnits.filter(x=>(kindFilter==="all"||x.stockKind===kindFilter)&&availableIds.has(x.id)).length} listas para vender · {availableUnits.filter(x=>(kindFilter==="all"||x.stockKind===kindFilter)&&!availableIds.has(x.id)).length} incompletas</p>}
        {admin&&!initialClient&&duplicateCandidates.length>0&&<section role="status" className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/20">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true"/>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Posibles duplicados de cuentas completas · {duplicateCandidates.length} registros</p>
              <p className="text-xs text-muted-foreground">Coinciden la plataforma y el usuario de la cuenta completa. Revisa cada registro antes de editarlo o retirarlo; esta alerta no modifica el inventario.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {duplicateCandidates.map(item=><Button key={item.id} type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{
              setToolsItem(item);
            }}>Revisar {stockPlatform(item.platform).label} · {STOCK_STATUS_LABELS[item.status]}</Button>)}
          </div>
        </section>}
        {deletedStock && <section className="rounded-2xl border p-3 space-y-3">
          <div className="flex items-center justify-between"><h3 className="font-semibold">Papelera de inventario</h3><Button size="sm" variant="ghost" onClick={()=>setDeletedStock(null)}>Cerrar</Button></div>
          {deletedStock.length===0 && <p className="text-sm text-muted-foreground">No hay cuentas eliminadas para recuperar.</p>}
          {deletedStock.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <div><p className="font-medium">{item.platform}</p><p className="text-xs text-muted-foreground">{new Date(item.deleted_at).toLocaleString("es-MX")}</p></div>
            <Button size="sm" disabled={busy} onClick={async()=>{
              if(!confirm("¿Recuperar esta cuenta y sus perfiles vinculados?")) return;
              setBusy(true);
              try {
                const count=await stockAdminRestoreDeleted({data:{code:getSavedCode(),id:item.id}});
                setDeletedStock(await stockAdminDeletedList({data:{code:getSavedCode()}}));
                await load();
                toast.success(`${count} registro(s) recuperados`);
              } catch(e){toast.error(err(e));} finally {setBusy(false);}
            }}>Restaurar</Button>
          </div>)}
        </section>}

          <div className="grid gap-3">
            {!compact && <div className="seller-tabs !m-0" aria-label="Estado del inventario">
              {([
                ["all", "Todos"],
                ["available", "Disponibles"],
                ["sold", "Vendidas"],
                ["expiring", "Por vencer"],
                ["review", "Validar cuenta"],
                ["expired", "Vencidas / bajas"],
              ] as [StockTab, string][]).map(([key, label]) => <button key={key} type="button" className={stockTab === key ? "active" : ""} aria-pressed={stockTab === key} onClick={() => setStockTab(key)}>{label} ({countTab(key)})</button>)}
            </div>}

            {busy ? <Loader2 className="mx-auto size-5 animate-spin" /> : null}
            <div className="overflow-hidden rounded-2xl border">
              {Array.from(new Set(tabItems.map(x=>isMicrosoftProduct(x.platform)&&!x.parentStockId&& !isContainer(x)?`links:${x.durationMonths}`:x.parentStockId||x.id))).map(rootId=>{
                const linkGroup=rootId.startsWith("links:");
                const groupKey=(x:StockItem)=>isMicrosoftProduct(x.platform)&&!x.parentStockId&&!isContainer(x)?`links:${x.durationMonths}`:x.parentStockId||x.id;
                const root=linkGroup?undefined:items.find(x=>x.id===rootId);
                const children=items.filter(x=>!isStockClosure(x.renewalStatus)&&(linkGroup?groupKey(x)===rootId:x.parentStockId===rootId)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
                const matched=tabItems.filter(x=>groupKey(x)===rootId);
                const profileHeader = (account: StockItem, profiles: StockItem[]) => <>
                  <StockPlatformMark name={account.platform} kind="profile" months={account.durationMonths} />
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-sm">{stockPlatform(account.platform).label}</strong>
                      <span className="ma2-profile-badge">Perfil</span>
                    </span>
                    <ProfileOccupancy slots={profiles.map(unit => profileSlot(unit, availableIds.has(unit.id)))} />
                  </span>
                </>;

                const units=children.length&&!linkGroup?matched.filter(x=>x.id!==rootId):matched;
                const renderUnit=(x:StockItem)=>{
                const d = daysUntil(x.expiresOn);
                const statusText = x.renewalStatus === "Pendiente de recuperación" ? x.renewalStatus : x.renewalStatus==="Baja anticipada" ? "Baja anticipada" : isExpired(x) ? "Caducada" : isContainer(x) ? "Dividida en perfiles · vigente" : needsReview(x) ? "Validar cuenta" : x.status==="available"&&admin&&!availableIds.has(x.id)?"Revisar datos o vigencia":x.status === "review" ? "Validar cuenta" : ["assigned", "expiring"].includes(x.status) && d !== null && d <= 7 && d >= 0 ? `Por vencer · ${d === 0 ? "hoy" : `${d}d`}` : STOCK_STATUS_LABELS[x.status];
                const platform = <><StockPlatformMark name={x.platform} kind={x.stockKind} months={x.durationMonths} /><span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{stockPlatform(x.platform).label}</span>
                  <span className="flex flex-wrap items-center gap-1 text-xs font-medium text-muted-foreground"><span className={x.stockKind==="profile"?"inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-sky-800 dark:bg-sky-950 dark:text-sky-200":"inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-violet-800 dark:bg-violet-950 dark:text-violet-200"}>{isMicrosoftProduct(x.platform)?"Links":x.stockKind==="profile"?"Perfiles":"Completa"}</span>{!isMicrosoftProduct(x.platform)&&x.stockKind==="profile"&&(x.profileName||(x.parentStockId?`Perfil ${children.findIndex(child=>child.id===x.id)+1}`:""))}{x.clientName?` · ${x.clientName}`:""}</span>
                  {x.status === "available" && !isContainer(x) && <span className="block text-xs text-muted-foreground">Vencimiento del cliente · Se calcula al entregar</span>}
                  {x.providerExpiresOn&&<span className={`block text-xs ${x.providerExpiresOn<businessToday()?"text-red-600 font-semibold":"text-muted-foreground"}`}>Proveedor: {x.providerExpiresOn}</span>}
                </span></>;
                const status = <span className="flex shrink-0 items-center gap-1.5 text-xs">
                  <span className={`size-2 shrink-0 rounded-full ${statusDot(x)}`} />{statusText}
                </span>;
                if (initialClient && availableIds.has(x.id) && can("stock_assign")) {
                  return <div key={x.id} className="flex items-center gap-2 border-b px-3 py-2 last:border-b-0">
                    {platform}{status}
                    <Button size="sm" disabled={busy} onClick={() => openManualDelivery(x)}>Asignar</Button>
                  </div>;
                }
                return (
                  <details key={x.id} className="seller-disclosure !rounded-none !border-x-0 !border-t-0 last:!border-b-0">
                    <summary>{admin && x.stockKind === "profile" && !x.parentStockId ? profileHeader(x, [x]) : <>{platform}{status}</>}</summary>
                    <div className="seller-disclosure-body flex flex-wrap gap-2">
                      {x.status === "available" && availableIds.has(x.id) && can("stock_assign") && <Button size="sm" disabled={busy} onClick={()=>openManualDelivery(x)}>Asignar</Button>}
                      {x.status === "review" && can("stock_edit") && <>
                        <Button size="sm" disabled={busy} onClick={() => openRelease(x)}>Liberar</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void resolveReview(x,"expire")}>Sin suscripción</Button>
                      </>}
                      {can("stock_edit") && <Button size="sm" variant="outline" onClick={() => {
                        setForm({ ...x }); setBulkMode(false); setSplitOnSave(false); setFormOpen(true);
                      }}><Pencil />Editar</Button>}
                      <Button size="sm" variant="ghost" onClick={() => setToolsItem(x)}>
                        <Settings2 />Detalles y acciones
                      </Button>
                    </div>
                  </details>
                );
                };
                if(compact&&!initialClient&&(stockTab==="available"||stockTab==="all")){
                  const simpleRow=(x:StockItem, linked:boolean)=>{
                    const ready=availableIds.has(x.id);
                    const assigned=!isExpired(x)&&["assigned","expiring"].includes(x.status);
                    const days=daysUntil(x.expiresOn);
                    const label=isExpired(x)?"Vencido":ready?"Disponible":assigned?(days!==null&&days<=7?"Por vencer":"Asignado"):x.status==="available"?"Datos incompletos":STOCK_STATUS_LABELS[x.status];
                    const dot=ready?"bg-emerald-500":x.status==="available"&&!isExpired(x)?"bg-amber-500":statusDot(x);
                    return <div key={x.id} className="flex min-w-0 items-center gap-2 border-b px-2 py-2 last:border-b-0">
                      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dot}`}/>
                      <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={()=>setToolsItem(x)}>
                        {admin && !linked && <StockPlatformMark name={x.platform} kind={x.stockKind} months={x.durationMonths} />}
                        <span className="min-w-0"><span className="block truncate text-sm font-medium">{linked?(linkGroup?`Link ${children.findIndex(child=>child.id===x.id)+1}`:x.profileName||`Perfil ${children.findIndex(child=>child.id===x.id)+1}`):`${stockPlatform(x.platform).label}${x.profileName?` · ${x.profileName}`:""}`}</span><span className="block truncate text-xs text-muted-foreground">{label}{x.clientName?` · ${x.clientName}`:""}{ready ? " · Se calcula al entregar" : ""}</span></span></button>
                      {ready&&can("stock_assign")&&<Button size="sm" disabled={busy} onClick={()=>openManualDelivery(x)}>Asignar</Button>}
                      {(!linked||linkGroup)&&<Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={linkGroup?"Opciones del link":"Opciones del perfil"} title={linkGroup?"Opciones del link":"Opciones del perfil"} onClick={()=>setToolsItem(x)}><Settings className="size-4"/></Button>}
                    </div>;
                  };
                  if(linkGroup){
                    const available=children.filter(x=>availableIds.has(x.id)).length;
                    const assigned=children.filter(x=>!isExpired(x)&&["assigned","expiring"].includes(x.status)).length;
                    const expired=children.filter(isExpired).length;
                    const other=children.length-available-assigned-expired;
                    return <details key={rootId} className="seller-disclosure !rounded-none !border-x-0 !border-t-0"><summary><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-primary"><Link2 className="size-4"/></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-1.5"><strong className="text-sm">Microsoft 365{(children[0]?.durationMonths ?? 1)>1?` · ${children[0].durationMonths} meses`:""}</strong><span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-200">Links</span></span><span className="mt-1 block text-xs"><span className="font-semibold text-emerald-700 dark:text-emerald-300">{available} disponibles</span> · <span className="text-sky-700 dark:text-sky-300">{assigned} asignados</span>{expired>0?` · ${expired} vencidos`:""}{other>0?` · ${other} por revisar`:""}</span></span></summary><div className="seller-disclosure-body space-y-1">{children.map(x=>simpleRow(x,true))}</div></details>;
                  }
                  if(!root||!children.length){
                    if (matched.every(x => x.stockKind === "profile")) return matched.map(renderUnit);
                  } else {
                    return <details key={rootId} className="seller-disclosure ma2-profile-card !rounded-none !border-x-0 !border-t-0">
                      <summary>{profileHeader(root, children)}</summary>
                      <div className="seller-disclosure-body space-y-1"><div className="flex items-center gap-2 border-b px-2 pb-2"><Button size="sm" variant="outline" className="w-full justify-center" onClick={()=>setToolsItem(root)}><Settings className="size-4"/>Información de la cuenta</Button></div>{children.map(x=>simpleRow(x,true))}</div>
                    </details>;
                  }
                }
                if(linkGroup||!root||!children.length)return matched.map(renderUnit);
                return <details key={rootId} className="seller-disclosure !rounded-none !border-x-0 !border-t-0">
                  <summary>{admin ? profileHeader(root, children) : <><StockPlatformMark name={stockPlatform(root.platform).label}/><span className="min-w-0 flex-1"><strong className="block text-sm">{stockPlatform(root.platform).label}</strong><span className="inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-200">Perfiles</span><span className="block truncate text-xs text-muted-foreground">{root.username}</span><span className="block text-xs">{children.filter(x=>availableIds.has(x.id)).length} de {children.length} perfiles disponibles</span></span></>}</summary>
                  <div className="seller-disclosure-body space-y-2"><p className="text-xs text-muted-foreground">{root.provider} · Proveedor: {root.providerExpiresOn||"Sin fecha registrada"} · Vigencia base: {root.expiresOn||"Sin fecha"}</p><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>setToolsItem(root)}>Datos de la cuenta</Button>{!initialClient&&admin&&can("stock_edit")&&children.some(child=>child.status!=="expired")&&<Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={()=>void cancelFamily(root)}>Dar de baja toda la cuenta</Button>}</div>{units.length?units.map(renderUnit):<p className="text-xs text-muted-foreground">Ningún perfil coincide con los filtros.</p>}{!initialClient&&stockTab==="available"&&children.some(child=>!units.some(unit=>unit.id===child.id))&&<details className="rounded-lg border p-2"><summary className="cursor-pointer text-xs font-medium">Otros perfiles de esta cuenta ({children.filter(child=>!units.some(unit=>unit.id===child.id)).length})</summary>{children.filter(child=>!units.some(unit=>unit.id===child.id)).map(renderUnit)}</details>}</div>
                </details>;
              })}
              {!tabItems.length && <div className="space-y-2 p-6 text-center text-sm text-muted-foreground">
                <p>No hay cuentas para esta búsqueda.</p>
                {compact && !initialClient && stockTab === "available" && (q.trim() || familyFilter || platformFilter) &&
                  <Button size="sm" variant="outline" onClick={() => { setStockTab("all"); setKindFilter("all"); setAvailability("all"); }}>
                    Buscar en todo el inventario
                  </Button>}
              </div>}
            </div>
          </div>

        {editor}

        {validityAction && <Dialog open onOpenChange={open => { if (!open) setValidityAction(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{validityAction.kind === "release" ? "Liberar cuenta" : "Confirmar renovación"}</DialogTitle>
              <DialogDescription>{validityAction.item.platform}</DialogDescription>
            </DialogHeader>
            {validityAction.kind === "release" ? <ReleaseStockForm
              date={providerValidity(validityAction.item, items.find(item => item.id === validityAction.item.parentStockId))}
              paramount={isParamountProfile(validityAction.item)}
              onConfirm={(date, accessRecovered) => resolveReview(validityAction.item, "release", date, accessRecovered)} />
            : <RenewStockForm expiresOn={validityAction.item.expiresOn}
              providerExpiresOn={providerValidity(validityAction.item, items.find(item => item.id === validityAction.item.parentStockId))}
              durationMonths={validityAction.item.customerDurationMonths || validityAction.item.durationMonths || 1}
              salePrice={validityAction.item.salePrice}
              onConfirm={(date, moveId, payment) => saveRenewal(validityAction.item, date, moveId, payment)} />}
          </DialogContent>
        </Dialog>}
        {admin && moveProfile && <Dialog open onOpenChange={open => { if (!open && !busy) setMoveProfile(null); }}>
          <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-3 sm:p-5">
            <DialogHeader className="pr-8 text-left">
              <DialogTitle>Reorganizar perfil</DialogTitle>
              <DialogDescription>{moveProfile.platform} · {moveProfile.clientName}</DialogDescription>
            </DialogHeader>
            <form className="space-y-2.5" onSubmit={async event => {
              event.preventDefault();
              const target = items.find(item => item.id === moveTargetId);
              if (busy || !target || !verifiedOldAccess) return;
              setBusy(true);
              try {
                await stockAdminMoveProfile({ data: {
                  code: getSavedCode(), sourceId: moveProfile.id, sourceVersion: moveProfile.updatedAt,
                  targetId: target.id, targetVersion: target.updatedAt, accessRemoved: true,
                } });
                await load();
                setMoveProfile(null);
                onValidityChanged?.();
                toast.success("Perfil reorganizado. La entrega y la vigencia se conservaron.");
              } catch (error) {
                toast.error(err(error));
              } finally {
                setBusy(false);
              }
            }}>
              <label className="seller-field">
                Perfil disponible de otra cuenta
                <select className="buyer-select" required value={moveTargetId} onChange={e => setMoveTargetId(e.target.value)}>
                  <option value="">Elegir perfil</option>
                  {items.filter(item => item.parentStockId && item.parentStockId !== moveProfile.parentStockId &&
                    item.stockKind === "profile" && item.platform.trim().toLowerCase() === moveProfile.platform.trim().toLowerCase() &&
                    availableIds.has(item.id) && !item.supportCaseId &&
                    providerValidity(item, items.find(parent => parent.id === item.parentStockId)) >= (moveProfile.expiresOn || businessToday()),
                  ).map(item => (
                    <option key={item.id} value={item.id}>{item.profileName || "Perfil"} · {item.username} · #{item.id.slice(-6)}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={verifiedOldAccess} onChange={e => setVerifiedOldAccess(e.target.checked)} />
                Confirmo que retiré el acceso anterior en la plataforma.
              </label>
              <Button className="w-full" disabled={busy || !moveTargetId || !verifiedOldAccess}>Confirmar reorganización</Button>
            </form>
          </DialogContent>
        </Dialog>}
        <Dialog open={Boolean(toolsItem)} onOpenChange={(value) => !value && setToolsItem(null)}>
          <DialogContent className={admin ? "ma2-stock-actions max-h-[90dvh] w-[calc(100%_-_1rem)] max-w-xl gap-2.5 overflow-y-auto rounded-2xl p-2.5 sm:p-4" : "max-h-[90vh] max-w-xl overflow-y-auto"}>
            {toolsItem ? <>
              <DialogHeader className={admin ? "pr-7 text-left" : undefined}>
                <DialogTitle className="flex items-center gap-2">
                  {admin ? <StockPlatformMark name={toolsItem.platform} kind={toolsItem.stockKind} months={toolsItem.durationMonths} />
                    : <Settings className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                  {toolsItem.platform}
                </DialogTitle>
                <DialogDescription className={admin ? "sr-only" : undefined}>Acciones y datos privados de esta cuenta.</DialogDescription>
              </DialogHeader>
              {admin ? <>
                {needsReview(toolsItem) && !toolsItem.supportCaseId && !toolsItem.familyHoldCaseId && <div className="flex flex-wrap gap-2">
                  <Button className="min-h-11" disabled={busy} onClick={()=>void stillWorking(toolsItem)}>Sigue funcionando</Button>
                  <Button className="min-h-11" variant="outline" disabled={busy} onClick={()=>void resolveReview(toolsItem,"expire")}>Sin suscripción</Button>
                </div>}

                <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5 text-center">
                  <div className="ma2-stock-summary"><span>{isMicrosoftInvitation(toolsItem) ? "Link de invitación" : "Usuario / Correo"}</span><strong className="ma2-account-address">{toolsItem.username || "Sin registrar"}</strong></div>
                  <div className="ma2-stock-summary"><span>Vigencia del proveedor</span><strong>{deliveryDateLabel(providerValidity(toolsItem, items.find(item => item.id === toolsItem.parentStockId))) || "Sin fecha"}</strong></div>
                  <div className="ma2-stock-summary"><span>Vigencia del cliente</span><strong>{toolsItem.status === "available" && !isContainer(toolsItem) ? "Al entregar" : deliveryDateLabel(toolsItem.expiresOn) || "Sin fecha"}</strong></div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="ma2-stock-summary ma2-stock-cost"><span>Costo</span><strong>{toolsItem.parentStockId ? "Cuenta principal" : toolsItem.cost === null ? "Sin capturar" : stockAmount(toolsItem.cost)}</strong></div>
                  <div className="ma2-stock-summary ma2-stock-price"><span>Precio de venta</span><strong>{isContainer(toolsItem) ? "Por perfil" : stockAmount(toolsItem.salePrice)}</strong></div>
                  <div className="ma2-stock-summary ma2-stock-profit"><span>Ganancia estimada</span><strong>{toolsItem.parentStockId || isContainer(toolsItem) || toolsItem.cost === null ? "—" : stockAmount(toolsItem.salePrice - toolsItem.cost)}</strong></div>
                </div>
                <div className="ma2-stock-action-grid grid grid-cols-4 gap-1.5">
                  <Button variant="outline" onClick={() => void copyFullAccess(toolsItem)}><Copy aria-hidden="true" />{isMicrosoftInvitation(toolsItem) ? "Invitación" : "Credenciales"}</Button>
                  <Button variant="outline" disabled={isContainer(toolsItem)} onClick={() => void copyFullAccess(toolsItem, true)}><MessageCircle aria-hidden="true" />WhatsApp</Button>
                  <Button variant="outline" onClick={() => { setForm({ ...toolsItem }); setBulkMode(false); setSplitOnSave(false); setFormOpen(true); setToolsItem(null); }}><Pencil aria-hidden="true" />Editar</Button>
                  <Button variant="outline"
                    disabled={busy || (!isContainer(toolsItem) && toolsItem.stockKind !== "profile" && toolsItem.status !== "available")}
                    onClick={() => void (toolsItem.stockKind === "profile" || isContainer(toolsItem) ? revertToComplete(toolsItem) : convertToProfiles(toolsItem))}><Users aria-hidden="true" />Convertir</Button>
                  <Button variant="outline" disabled={isContainer(toolsItem) || toolsItem.status !== "available" || !availableIds.has(toolsItem.id)}
                    onClick={() => openManualDelivery(toolsItem)}><PackageCheck aria-hidden="true" />Asignar</Button>
                  <Button variant="outline" onClick={() => void openHistory(toolsItem)}><History aria-hidden="true" />Historial</Button>
                  {isContainer(toolsItem) ? <Button variant="outline" disabled>Reportar</Button> : <ReportAccountButton stockId={toolsItem.id} compact />}
                  <Button variant="outline" disabled={busy || (isContainer(toolsItem)
                    ? !items.some(item => item.parentStockId === toolsItem.id && item.status !== "expired")
                    : toolsItem.status === "expired")}
                    onClick={() => void (isContainer(toolsItem) ? cancelFamily(toolsItem) : earlyCancel(toolsItem))}><Archive aria-hidden="true" />Dar de baja</Button>
                </div>
                <Button variant="ghost" className="justify-self-center text-destructive" onClick={() => void remove(toolsItem.id)}><Trash2 className="size-4" />Eliminar cuenta</Button>
              </> : (
              <div className="grid gap-2 rounded-xl border p-3 text-sm sm:grid-cols-2">
                {toolsItem.username ? <p><b>{isMicrosoftInvitation(toolsItem)?"Link de invitación:":"Usuario/correo:"}</b> {toolsItem.username}</p> : null}
                {toolsItem.profileName&&<p><b>Perfil:</b> {toolsItem.profileName}</p>}
                {toolsItem.profilePin ? <p><b>PIN:</b> {toolsItem.profilePin}</p> : null}
                <p><b>Vigencia proveedor:</b> {toolsItem.providerExpiresOn||"Sin fecha registrada"}</p>
                {toolsItem.clientName ? <p><b>Cliente:</b> {toolsItem.clientName}</p> : null}
                {items.some(item => item.parentStockId === toolsItem.id) && <p>Cuenta dividida en perfiles. Cada perfil tiene su propia disponibilidad.</p>}
                {toolsItem.status === "available" && !isContainer(toolsItem) ? <p><b>Vencimiento del cliente:</b> Se calcula al entregar</p>
                  : toolsItem.expiresOn ? <p><b>Vigencia cliente/base:</b> {toolsItem.expiresOn}</p> : null}
                {toolsItem.renewalStatus ? <p><b>Renovación:</b> {toolsItem.renewalStatus}</p> : null}
                {toolsItem.renewalNotifiedAt ? <p><b>Último aviso:</b> {new Date(toolsItem.renewalNotifiedAt).toLocaleString("es-MX")}</p> : null}
                {!toolsItem.parentStockId && <p><b>Costo:</b> {toolsItem.cost === null ? "Sin capturar" : `$${toolsItem.cost.toFixed(2)}`}</p>}
                {!isContainer(toolsItem)&&toolsItem.salePrice ? <p><b>Venta:</b> ${toolsItem.salePrice.toFixed(2)}</p> : null}
                {!isContainer(toolsItem)&&toolsItem.cost !== null && (toolsItem.cost > 0 || toolsItem.salePrice) ? <p><b>Ganancia:</b> ${(toolsItem.salePrice - toolsItem.cost).toFixed(2)}</p> : null}
              </div>
              )}
              {admin && (toolsItem.profileName || toolsItem.clientName || toolsItem.renewalStatus || toolsItem.renewalNotifiedAt) && (
                <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {toolsItem.profileName && <span>Perfil: {toolsItem.profileName}</span>}
                  {toolsItem.clientName && <span>Cliente: {toolsItem.clientName}</span>}
                  {toolsItem.renewalStatus && <span>{toolsItem.renewalStatus}</span>}
                  {toolsItem.renewalNotifiedAt && <span>Último aviso: {new Date(toolsItem.renewalNotifiedAt).toLocaleString("es-MX")}</span>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {!isContainer(toolsItem)&&toolsItem.profilePin ? <Button size="sm" variant="outline" onClick={() => void copyValue("PIN", toolsItem.profilePin)}><Copy className="mr-1 size-3.5" />PIN</Button> : null}
                {!isContainer(toolsItem)&&toolsItem.panelUrl ? <Button size="sm" variant="outline" onClick={() => void copyValue("Link del panel", toolsItem.panelUrl)}><Copy className="mr-1 size-3.5" />Panel</Button> : null}
                {!isContainer(toolsItem)&&toolsItem.panelUsername ? <Button size="sm" variant="outline" onClick={() => void copyValue("Usuario del panel", toolsItem.panelUsername)}><Copy className="mr-1 size-3.5" />Usuario panel</Button> : null}
                {can("stock_view_password") && !isContainer(toolsItem) && toolsItem.panelPassword ? <Button size="sm" variant="outline" onClick={() => void copyValue("Contraseña del panel", toolsItem.panelPassword)}><Copy className="mr-1 size-3.5" />Clave panel</Button> : null}
                {!admin && <>
                {can("stock_view_password") ? <Button size="sm" variant="outline" onClick={() => void copyFullAccess(toolsItem)}><Copy className="mr-1 size-3.5" />{isMicrosoftInvitation(toolsItem)?"Copiar invitación":"Copiar credenciales"}</Button> : null}
                {can("stock_view_password") && !isContainer(toolsItem) ? <Button size="sm" variant="outline" onClick={() => void copyFullAccess(toolsItem, true)}><MessageCircle className="mr-1 size-3.5" />Copiar mensaje para WhatsApp</Button> : null}
                </>}
                {toolsItem.protectedDeliveryId ? <Button size="sm" variant="outline" onClick={() => void copyProtectedLink(toolsItem, true)}><Copy className="mr-1 size-3.5" />Copiar mensaje con link</Button> : null}
                {toolsItem.protectedDeliveryId ? <Button size="sm" variant="outline" onClick={() => void copyProtectedLink(toolsItem)}><Copy className="mr-1 size-3.5" />Documento protegido</Button> : null}
                {toolsItem.status === "provider_replacement" && !toolsItem.supportCaseId && admin && can("stock_edit") &&
                  <Button size="sm" onClick={() => {
                    setForm({ ...toolsItem, status: "assigned", renewalStatus: "Reposición de proveedor" });
                    setBulkMode(false); setSplitOnSave(false); setFormOpen(true); setToolsItem(null);
                  }}>Registrar cuenta nueva del proveedor</Button>}
                {admin && toolsItem.parentStockId && ["assigned", "expiring"].includes(toolsItem.status) &&
                  !toolsItem.supportCaseId && toolsItem.expiresOn && toolsItem.expiresOn >= businessToday() && (
                  <Button size="sm" variant="outline" onClick={() => {
                    setMoveTargetId(""); setVerifiedOldAccess(false); setMoveProfile(toolsItem); setToolsItem(null);
                  }}>Reorganizar perfil</Button>
                )}
                {!admin && <>
                {can("stock_edit") ? <Button size="sm" variant="outline" onClick={() => { setForm({ ...toolsItem }); setBulkMode(false); setSplitOnSave(false); setFormOpen(true); setToolsItem(null); }}><Pencil className="mr-1 size-3.5" />Editar datos</Button> : null}
                {can("stock_edit") && can("stock_add") && toolsItem.stockKind !== "profile" && toolsItem.status === "available" ? <Button size="sm" variant="outline" onClick={() => void convertToProfiles(toolsItem)}>Convertir a perfiles</Button> : null}
                {can("stock_edit") && toolsItem.stockKind === "profile" ? <Button size="sm" variant="outline" onClick={() => void revertToComplete(toolsItem)}>Revertir a completa</Button> : null}
                {can("stock_assign") && !isContainer(toolsItem) && toolsItem.status === "available" && (!admin||availableIds.has(toolsItem.id)) ? <Button size="sm" variant="outline" onClick={() => openManualDelivery(toolsItem)}><PackageCheck className="mr-1 size-3.5" />Asignar a cliente</Button> : null}
                <Button size="sm" variant="outline" onClick={() => void openHistory(toolsItem)}><History className="mr-1 size-3.5" />Ver historial</Button>
                {admin&&can("stock_edit")&&!isContainer(toolsItem)&&<ReportAccountButton stockId={toolsItem.id}/>}
                </>}
                {["assigned","expiring","expired","review"].includes(toolsItem.status) && (toolsItem.clientName || toolsItem.deliveredOn) && can("stock_edit") ? <>
                {!demo && !["Sin suscripción", "Baja anticipada"].includes(toolsItem.renewalStatus) && (ownerToken && ownerNoticeTemplates && validWhatsApp(toolsItem.clientWhatsapp) ? (
                  <WhatsAppNotice ownerToken={ownerToken} phone={toolsItem.clientWhatsapp}
                    client={toolsItem.clientName} service={toolsItem.platform} expiry={toolsItem.expiresOn}
                    daysLeft={daysUntil(toolsItem.expiresOn)} onMark={() => void setRenewalStatus(toolsItem, "Avisado")} />
                ) : <Button size="sm" onClick={() => void informClient(toolsItem)}><BellRing className="mr-1 size-3.5" />Informar al cliente</Button>)}
                {!["Sin suscripción", "Baja anticipada"].includes(toolsItem.renewalStatus) && <Button size="sm" variant="outline" onClick={() => void setRenewalStatus(toolsItem, "Quiere renovar")}>Quiere renovar</Button>}<Button size="sm" variant="outline" disabled={busy || ["Sin suscripción", "Baja anticipada"].includes(toolsItem.renewalStatus)} onClick={() => void renew(toolsItem)}>Renovó</Button>
                {(toolsItem.status === "review" || isExpired(toolsItem)) && <Button size="sm" variant="outline" onClick={() => openRelease(toolsItem)}>Liberar</Button>}
                {toolsItem.renewalStatus !== "Sin suscripción" && (!admin || !needsReview(toolsItem)) && <Button size="sm" variant="destructive" onClick={() => void resolveReview(toolsItem,"expire")}>Sin suscripción</Button>}</> : null}

                {!admin && can("stock_edit") && !isContainer(toolsItem) && toolsItem.status !== "expired" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void earlyCancel(toolsItem)}>Baja anticipada</Button> : null}
                {!admin && can("stock_delete") ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(toolsItem.id)}><Trash2 className="mr-1 size-3.5" />Eliminar</Button> : null}
              </div>
            </> : null}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(deliver)} onOpenChange={(value) => !value && setDeliver(null)}>
          <DialogContent className={admin
            ? "ma2-sale-editor max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-xl gap-2.5 overflow-x-hidden overflow-y-auto rounded-2xl bg-card p-3 sm:p-5"
            : "max-h-[90dvh] w-[calc(100%_-_1rem)] max-w-xl overflow-y-auto"}>
            {deliver ? <>
              <DialogHeader className={admin ? "pr-8 text-left" : undefined}>
                <DialogTitle>Registrar entrega</DialogTitle><DialogDescription>Venta desde Stock</DialogDescription>
              </DialogHeader>
              <section className={admin ? "space-y-2 rounded-xl border p-2.5" : "seller-card space-y-2"}>
                <div className="flex min-w-0 items-center gap-2">
                  <StockPlatformMark name={stockPlatform(deliver.platform).label} />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">{stockPlatform(deliver.platform).label}</p>
                    <p className="text-xs text-muted-foreground">{deliver.stockKind === "profile" ? "Perfil" : "Cuenta completa"} · {deliver.durationMonths || 1} {(deliver.durationMonths || 1) === 1 ? "mes" : "meses"}</p>
                  </div>
                  {admin && <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium">
                    <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" /> En Stock
                  </span>}
                </div>
                {admin ? (
                  <dl className="grid grid-cols-3 gap-1.5 border-t pt-2 text-xs">
                    <div className="min-w-0"><dt className="text-muted-foreground">Proveedor</dt>
                      <dd className="break-words font-semibold">{deliver.provider || "Sin registrar"}</dd></div>
                    <div className="min-w-0 border-l pl-1.5"><dt className="text-muted-foreground">Costo</dt>
                      <dd className="break-words font-semibold">{deliver.cost == null ? "Sin capturar" : `$${deliver.cost.toFixed(2)}`}</dd></div>
                    <div className="min-w-0 border-l pl-1.5"><dt className="text-muted-foreground">Vence proveedor</dt>
                      <dd className="break-words font-semibold">{deliveryDateLabel(deliver.providerExpiresOn) || "Sin fecha"}</dd></div>
                  </dl>
                ) : deliver.providerExpiresOn && <p className="text-xs text-muted-foreground">Vence con el proveedor el {deliveryDateLabel(deliver.providerExpiresOn)}</p>}
              </section>
              {admin && <>
                <details className="seller-disclosure">
                  <summary className="ma2-sale-band text-sm font-medium"><KeyRound className="size-4 text-primary" aria-hidden="true" /> Credenciales y detalles</summary>
                  <div className="seller-disclosure-body space-y-1 text-xs">
                    <p className="break-all"><b>{isMicrosoftInvitation(deliver) ? "Invitación" : "Usuario / correo"}:</b> {deliver.username || "Sin registrar"}</p>
                    {deliver.password && <p className="flex flex-wrap items-center gap-2 break-all">
                      <b>Contraseña:</b> <span>{showPass ? deliver.password : "••••••••"}</span>
                      <Button type="button" variant="ghost" size="icon" className="size-8"
                        aria-label={showPass ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShowPass(value => !value)}>
                        {showPass ? <EyeOff /> : <Eye />}
                      </Button>
                    </p>}
                    {deliver.profileName && <p className="break-words"><b>Perfil:</b> {deliver.profileName}</p>}
                  </div>
                </details>
                <h3 className="ma2-sale-band rounded-lg px-2.5 py-2 text-sm font-semibold">Datos de la venta</h3>
              </>}
              <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
                {admin && (
                  <div className="space-y-2 sm:col-span-2">
                    <ClientPicker clients={registeredClients} value={clientChoice === "manual" ? "" : clientChoice}
                      onChange={client => {
                        if (client) setRegisteredClients(previous => [...previous.filter(row => row.id !== client.id), client]);
                        setClientChoice(client?.id || "manual");
                        setDeliverClient(client?.name || "");
                        setDeliverWhatsapp(client?.whatsapp || "");
                      }} />
                    {(clientsLoading || clientLoadError) && <p role="status" className="text-xs text-muted-foreground">
                      {clientsLoading ? "Cargando clientes…" : "No se pudieron cargar los clientes. Puedes agregar uno con su WhatsApp."}
                    </p>}
                  </div>
                )}
                {!admin && <><div><Label>Nombre (opcional)</Label><Input value={deliverClient} readOnly={admin && clientChoice !== "manual"} onChange={(e) => { setDeliverClient(e.target.value); }} /></div>
                <div><Label>WhatsApp (obligatorio)</Label><ContactPhoneInput value={deliverWhatsapp} disabled={clientsLoading || (admin && clientChoice !== "manual")} onChange={value=>{
                  setDeliverWhatsapp(value);
                  const matches = validWhatsApp(value)
                    ? registeredClients.filter(c => phoneNumber(c.whatsapp) === phoneNumber(value))
                    : [];
                  const match = matches.find(c => c.id === clientChoice) || (matches.length === 1 ? matches[0] : undefined);
                  if (match) {
                    setClientChoice(match.id); setDeliverClient(match.name);
                  } else {
                    if (clientChoice !== "manual") { setDeliverClient(""); }
                    setClientChoice("manual");
                  }
                }} onName={name=>{if(!deliverClient.trim())setDeliverClient(name);}}/></div></>}
                {admin && <label className="seller-field sm:col-span-2">Duración del servicio
                  <select className="buyer-select min-h-11" value={serviceMonths} onChange={event => {setServiceMonths(Number(event.target.value));setDeliverStockExpires("");}}>
                    {Array.from(new Set([1, 2, 3, 6, 12, serviceMonths])).sort((a,b)=>a-b).map(months =>
                      <option key={months} value={months}>{months} {months === 1 ? "mes" : "meses"}</option>)}
                  </select>
                </label>}
                <div className="min-w-0 space-y-1 sm:col-span-2">
                  <Label htmlFor="delivery-sale-price">Precio de venta</Label>
                  <Input id="delivery-sale-price" type="number" inputMode="decimal" min={0} step="0.01"
                    value={deliverSalePrice} onChange={event => {setDeliverSalePrice(event.target.value);setReceiptMove("");}} />
                </div>
                {paidDelivery && <fieldset className="grid gap-2 sm:col-span-2">
                  <legend className="text-sm font-medium">Ingreso de la venta</legend>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={receiptMode==="existing"} onChange={event=>{setReceiptMode(event.target.checked?"existing":"new");setReceiptError("");}} />
                    El ingreso ya está registrado
                  </label>
                  {receiptMode==="existing"
                    ? <select aria-label="Ingreso registrado" className="buyer-select min-h-11" value={receiptMove} onChange={event=>setReceiptMove(event.target.value)}>
                        <option value="">{receiptMoves ? "Selecciona un ingreso del mismo importe" : "Cargando ingresos…"}</option>
                        {receiptMoves?.filter(move=>Number(move.amount_cents)===Math.round(Number(deliverSalePrice)*100)).map(move=>
                          <option key={move.id} value={move.id}>{deliveryDateLabel(move.occurred_on)} · {move.reference}</option>)}
                      </select>
                    : <select aria-label="Cuenta receptora" className="buyer-select min-h-11" value={receiptAccount} onChange={event=>setReceiptAccount(event.target.value)}>
                        <option value="">{receiptAccounts ? "Selecciona la cuenta receptora" : "Cargando cuentas…"}</option>
                        {receiptAccounts?.map(account=><option key={account.id} value={account.id}>{account.name}</option>)}
                      </select>}
                  {receiptError && <p role="alert" className="text-xs">{receiptError}</p>}
                </fieldset>}
                <div className="min-w-0 space-y-2 sm:col-span-2">
                  <DeliveryDates deliveredOn={deliveryDay} expiresOn={deliveryExpiry}
                    deliveryLabel="Fecha de entrega" expiryLabel="Vencimiento del cliente" />
                  {admin && providerShortfall && <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:border-amber-600 dark:bg-amber-950/30 dark:text-amber-200">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    El proveedor vence el {deliveryDateLabel(deliver.providerExpiresOn)}, antes del vencimiento del cliente.
                  </p>}
                  <details className="text-sm">
                    <summary className="cursor-pointer font-medium">Ajustar vencimiento</summary>
                    <label className="seller-field mt-2">Fecha acordada con el cliente
                      <Input type="date" min={businessToday()} className="min-w-0 max-w-full" value={deliverStockExpires} onChange={(e) => setDeliverStockExpires(e.target.value)} />
                    </label>
                  </details>
                </div>
                {!admin && <>
                <div className="sm:col-span-2 space-y-2"><Label>Agregar documento desde tu celular (opcional)</Label><Input type="file" accept=".pdf,.doc,.docx,image/*" onChange={async (e) => { const file = e.target.files?.[0]; e.currentTarget.value = ""; if (!file) return; try { setDeliveryAttachment(await fileToAttachment(file)); } catch (error) { toast.error(err(error)); } }} />{deliveryAttachment ? <div className="flex items-center gap-2 rounded-xl border p-2 text-sm"><FileUp className="size-4" /><span className="min-w-0 flex-1 truncate">{deliveryAttachment.name}</span><Button type="button" size="sm" variant="ghost" onClick={() => setDeliveryAttachment(null)}>Quitar</Button></div> : <p className="text-[11px] text-muted-foreground">PDF, Word o imagen · máximo 5 MB.</p>}</div>
                <div className="sm:col-span-2"><p className="mb-2 text-sm font-semibold">Documento protegido</p><div className="grid gap-2 sm:grid-cols-2"><Button type="button" variant={protect ? "default" : "outline"} onClick={() => setProtect(true)}>Con contraseña</Button><Button type="button" variant={!protect ? "default" : "outline"} onClick={() => { setProtect(false); setAccessPassword(""); setConfirmPassword(""); }}>Sin contraseña</Button></div></div>
                {protect ? <><div><Label>Contraseña del documento</Label><Input type="password" value={accessPassword} onChange={(e) => setAccessPassword(e.target.value)} /></div><div><Label>Confirmar contraseña</Label><Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></div></> : null}
                <div><Label>Vigencia del documento (días)</Label><Input type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} /></div><div><Label>Límite de accesos</Label><Input type="number" min={0} value={views} onChange={(e) => setViews(e.target.value)} /></div>
                </>}
              </div>
              <div className={admin ? "flex gap-2 [&>button:first-child]:flex-1" : "flex gap-2"}>
                <Button onClick={() => void send()} disabled={busy || (clientsLoading)}>
                  <PackageCheck className="size-4" aria-hidden="true" /> {admin ? "Entregar" : "Confirmar entrega"}
                </Button>
                <Button variant="outline" onClick={() => setDeliver(null)}>Cancelar</Button>
              </div>
            </> : null}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(deliveryResult)} onOpenChange={value => { if (!value) {setDeliveryResult(null);onDelivered?.();} }}>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>Entrega registrada</DialogTitle><DialogDescription>Elige cómo compartir el servicio con tu cliente.</DialogDescription></DialogHeader>
            {deliveryResult ? <div className="grid gap-2">
              {can("stock_view_password") ? <Button onClick={() => void copyFullAccess(deliveryResult.item)}><Copy className="mr-1 size-4" />Copiar credenciales</Button> : null}
              {can("stock_view_password") && deliveryResult.ficha ? <Button variant="outline" onClick={() => void copyValue("Ficha de entrega", deliveryResult.ficha)}>Copiar ficha de entrega</Button> : null}
              {deliveryResult.link && <><Button variant="outline" onClick={() => void copyValue("Mensaje con link", deliveryResult.text.includes(deliveryResult.link) ? deliveryResult.text : deliveryResult.text + "\n" + deliveryResult.link)}>Copiar mensaje con link</Button>
              <Button variant="outline" onClick={() => void copyValue("Enlace de entrega", deliveryResult.link)}>🔗 Copiar enlace de entrega</Button></>}
              {!demo && <Button variant="outline" onClick={() => window.open("https://wa.me/" + deliveryResult.phone + "?text=" + encodeURIComponent(deliveryResult.text), "_blank", "noopener,noreferrer")}><MessageCircle className="mr-1 size-4" />Compartir por WhatsApp</Button>}
              {!demo && deliveryResult.password ? <Button variant="outline" onClick={() => window.open("https://wa.me/" + deliveryResult.phone + "?text=" + encodeURIComponent("Contraseña del documento protegido: " + deliveryResult.password), "_blank", "noopener,noreferrer")}>Enviar contraseña del documento por WhatsApp</Button> : null}
              <Button variant="ghost" onClick={() => {setDeliveryResult(null);onDelivered?.();}}>{onDelivered ? "Ir a Entregas" : "Cerrar"}</Button>
            </div> : null}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(historyItem)} onOpenChange={(value) => !value && setHistoryItem(null)}>
          <DialogContent className="max-w-xl"><DialogHeader><DialogTitle>Historial · {historyItem?.platform || "Cuenta"}</DialogTitle></DialogHeader><div className="max-h-[60vh] space-y-2 overflow-y-auto">{history.map((h) => <p key={h.id} className="rounded-lg bg-muted/40 p-2 text-xs"><b>{new Date(h.createdAt).toLocaleString("es-MX")}</b> · {h.action} · {h.detail}</p>)}{!history.length ? <p className="text-sm text-muted-foreground">Sin movimientos registrados.</p> : null}</div></DialogContent>
        </Dialog>
    </ToolFrame>
  );
}
