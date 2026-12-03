import { ReportAccountProvider, SupportPanel } from "./support-panel";
import { groupPlatforms } from "@/lib/stock/master-products";
import { UnifiedClients } from "./unified-clients";
import { WebOrders } from "@/components/customer/web-orders";
import { RechargePanel } from "@/components/recharges/recharge-panel";
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Store,
  Pencil,
  X,
  Bell,
  Menu,
  Moon,
  Sun,
  LogOut,
  RefreshCw,
  ExternalLink,
  Copy,
  QrCode,
  Plus,
  Boxes,
  PackageCheck,
  Layers,
  ClipboardList,
  ArchiveX,
} from "lucide-react";
import { toast } from "sonner";
import qrcode from "qrcode-generator";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useCatalogStore } from "@/lib/catalog/store";
import { mainStoreLink } from "@/lib/catalog/links";
import { ProductPricing } from "@/components/customer/product-pricing";
import { FinancePanel } from "./finance-panel";
import { QuickFinance } from "./quick-finance";
import { StockPlatformMark } from "./stock-platform-mark";
import { ReportVisualHelpEditor } from "./report-visual-help-editor";
import { ReportSettingsPanel } from "./report-settings-panel";
import { getSavedCode } from "@/lib/notify/client";
import { copyText } from "@/lib/browser/clipboard";
import { adminDashboard } from "@/lib/stock/dashboard.functions";
import { suggestedPurchaseQuantity } from "@/lib/stock/dashboard-summary";
import { opsLoad } from "@/lib/workspace/operations.functions";
import { money, type Module, type OpsRecord } from "@/lib/workspace/model";
import { ResourcePanel, WalletPanel, EmptyState, errorText, type Entry } from "./resource-panel";
import { GamesPanel, StockInsights } from "./insights-panels";
import { StockManagerDialog } from "@/components/catalog/stock-manager-dialog";
import { CyberDocsOrdersDialog } from "@/components/catalog/cyberdocs-orders-dialog";
import { NotificationsDialog } from "@/components/catalog/notifications-dialog";
import { GalleryContents } from "@/components/catalog/platform-gallery-dialog";
import { MethodsDialog } from "@/components/catalog/methods-dialog";
import { MenusDialog } from "@/components/catalog/menus-dialog";
import { SalesDialog } from "@/components/catalog/sales-dialog";
import { AdminBar } from "@/components/catalog/admin-bar";
import { SystemStatusDialog } from "@/components/catalog/system-status-dialog";
import { AppearanceEditor } from "@/components/catalog/appearance-editor";
import { StockComboPlanner } from "@/components/workspace/stock-combo-planner";
import { mainAppearanceLoad, mainAppearanceSave } from "@/lib/appearance/main-store.functions";
import { normalizeAppearance, appearanceStyle, type Appearance } from "@/lib/appearance/theme";
import {useMa2Appearance} from "@/hooks/use-ma2-appearance";
import { renewalLimits, INVENTORY_DOT_CLASSES, inventoryTone } from "@/lib/stock/traffic-light";
const CostCalculator = lazy(() => import("./cost-calculator").then(module => ({ default: module.CostCalculator })));

const PosPanel = lazy(() => import("./pos-panel").then(module => ({ default: module.PosPanel })));

const SECTIONS = [
  ["home", "📊", "Inicio"],
  ["pos", "🧾", "Caja"],
  ["finance", "💰", "Finanzas"],
  ["calculator", "🧮", "Calculadora"],
  ["shop", "🏷️", "Productos y precios"],
  ["reports", "🛠️", "Soporte"],
  ["questions", "💬", "Dudas de clientes"],
  ["clients", "👥", "Clientes"],
  ["web-shops", "🏪", "Tiendas contratadas y servicios"],
  ["wallet", "💸", "Recargas"],
  ["credit", "💳", "Créditos"],
  ["inventory", "📦", "Inventario"],
  ["orders", "📝", "Pedidos"],
  ["providers", "🤝", "Proveedores"],
  ["notices", "📢", "Avisos"],
  ["referrals", "🎁", "Referidos"],
  ["songs", "🎵", "Música"],
  ["games", "🎮", "Juegos"],
  ["memory", "🕹️", "Juegos de memoria"],
  ["appearance", "🎨", "Apariencia"],
  ["settings", "⚙️", "Configuración"],
  ["documents", "🗂️", "Bóveda de documentos"],
  ["methods", "📖", "Métodos"],
  ["subscription", "💳", "Planes y suscripciones"],
  ["gallery", "🖼️", "Guías de ingreso"],
  ["extras","✨","Extras"],
] as const;
export type Section = (typeof SECTIONS)[number][0];
export type NavigationTarget = Section | "expiry" | "combos";
const NAV_GROUPS: {main:Section; label?:string; children:Section[]}[] = [
  {main:"home",children:[]},
  {main:"inventory",children:[]},
  {main:"orders",children:[]},
  {main:"clients",children:["questions","referrals","wallet","credit"]},
  {main:"web-shops",children:[]},
  {main:"reports",children:[]},
  {main:"finance",children:["calculator","pos"]},
  {main:"providers",children:[]},
  {main:"gallery",children:[]},
  {main:"notices",children:[]},
  {main:"settings",label:"Ajustes",children:["appearance","subscription"]},
  {main:"documents",children:[]},
  {main:"methods",children:[]},
  {main:"extras",children:["songs","games","memory"]},
];
type Summary = Awaited<ReturnType<typeof adminDashboard>>;
export function SellerLayout({
  section,
  onSection,
  shareUrl,
  name,
  dark,
  onTheme,
  onLogout,
  children,
  onNotifications,
  appearance,
  availableSections,
  showStoreLink = true,
}: {
  section: Section;
  onSection: (section: Section) => void;
  shareUrl: string;
  name: string;
  dark: boolean;
  onTheme: () => void;
  onLogout: () => void;
  children: ReactNode;
  onNotifications?: () => void;
  appearance?: Appearance;
  availableSections?: readonly Section[];
  showStoreLink?: boolean;
}) {
  useMa2Appearance(appearance);
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState(false);
  const [qrData, setQrData] = useState("");
  const [expanded,setExpanded]=useState<Section|null>(null);
  const selected = SECTIONS.find((s) => s[0] === section)!;
  const isVisible=(id:Section)=>!availableSections || availableSections.includes(id);
  const go=(id:Section)=>{onSection(isVisible(id)?id:"home");setOpen(false);};
  const groups=availableSections?NAV_GROUPS.filter(group=>isVisible(group.main)).map(group=>({
    ...group,children:group.children.filter(isVisible),
  })):NAV_GROUPS;
  const parent = section==="shop"||section==="combos"?"inventory":NAV_GROUPS.find((group) => group.children.includes(section))?.main ?? "home";
  const navButton=(id:Section,label?:string)=>{const item=SECTIONS.find(s=>s[0]===id)!;return <button key={id} onClick={()=>go(id)} className={`w-full ${id===section?"active":""}`} aria-current={id===section?"page":undefined}><span aria-hidden="true">{item[1]}</span>{label||item[2]}</button>;};
  const nav = (
    <>
      <p className="seller-nav-caption">PANEL</p>
      <nav aria-label="Panel de tu negocio">
        {groups.map(group=>{const active=group.main===section||group.children.includes(section),show=expanded===group.main;return <div key={group.main} className="min-w-0">
          <div className={`flex items-center gap-1 rounded-xl ${active&&group.main!==section?"bg-primary/5":""}`}><div className="min-w-0 flex-1">{navButton(group.main,group.label)}</div>{group.children.length>0&&<button type="button" aria-label={`${show?"Ocultar":"Mostrar"} opciones de ${group.label||SECTIONS.find(s=>s[0]===group.main)?.[2]}`} aria-expanded={show} onClick={()=>setExpanded(show?null:group.main)} className="!w-9 !shrink-0 !justify-center !px-1"><span aria-hidden="true">{show?"▴":"▾"}</span></button>}</div>
          {show&&<div className="ml-3 border-l border-border pl-2">{group.children.map(id=>navButton(id))}</div>}
        </div>;})}
      </nav>
    </>
  );
  const shareCard = (
    <section className="seller-card ma2-store-link flex flex-wrap items-center justify-between gap-3" aria-label="Mi tienda web">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border bg-card text-primary">
          {appearance?.logoImage
            ? <img src={appearance.logoImage} alt="" className="size-full object-contain" />
            : <Store className="size-6" aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold">Mi tienda web</h2>
          <a href={shareUrl} className="break-all text-sm font-semibold text-primary hover:underline">
            {shareUrl.replace(/^https?:\/\//, "")}
          </a>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" asChild><a href={shareUrl}><ExternalLink /> Ver tienda</a></Button>
        <Button type="button" size="sm" variant="outline" onClick={async () => {
          try {
            await copyText(shareUrl);
            toast.success("Enlace copiado");
          } catch {
            toast.error("No se pudo copiar el enlace");
          }
        }}><Copy /> Copiar</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => {
          const code = qrcode(0, "M");
          code.addData(shareUrl);
          code.make();
          setQrData(code.createDataURL(5, 8));
          setQr(true);
        }}><QrCode /> QR</Button>
        {isVisible("appearance")&&<Button type="button" size="sm" variant="ghost" onClick={() => go("appearance")}>
          <Pencil /> {appearance?.logoImage ? "Cambiar logo" : "Agregar logo"}
        </Button>}
      </div>
    </section>
  );
  return (
    <div
      className="seller-app ma2-unified ma2-admin-panel"
      style={appearanceStyle(appearance)}
      data-season={appearance?.season || "normal"}
    >
      <header className="seller-topbar">
        <div className="flex items-center gap-2">
          <button
            className="seller-icon-button seller-mobile-toggle"
            aria-label="Abrir menú del panel"
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5" />
          </button>
          <button
            className="seller-logo"
            onClick={() => onSection("home")}
            aria-label="Ir al inicio"
          >
            {appearance?.logoImage ? (
              <img
                src={appearance.logoImage}
                alt="Logo del negocio"
                className="h-full w-full object-contain"
              />
            ) : (
              availableSections ? name.trim().slice(0,1).toUpperCase() : "MA²"
            )}
          </button>
          <span className="seller-topbar-name">{name}</span>
        </div>
        <div className="flex items-center gap-1">
          {(!availableSections || onNotifications)&&<button
            className="seller-icon-button"
            aria-label="Avisos y notificaciones"
            onClick={() => (onNotifications ? onNotifications() : onSection("settings"))}
          >
            <Bell className="size-4" />
          </button>}
          <button
            className="seller-icon-button"
            aria-label={dark ? "Activar modo claro" : "Activar modo oscuro"}
            onClick={onTheme}
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button className="seller-exit" onClick={onLogout}>
            <LogOut className="size-3.5" />
            Salir
          </button>
        </div>
      </header>
      <aside className="seller-sidebar">{nav}</aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          className="seller-drawer ma2-themed-drawer w-[78vw] max-w-[290px] overflow-y-auto p-4"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Panel de {name}</SheetTitle>
            <SheetDescription>Selecciona un apartado de administración.</SheetDescription>
          </SheetHeader>
          {nav}
        </SheetContent>
      </Sheet>
      <main className="seller-main" id="seller-main">
        <div className="seller-page-heading">
          <div>
            <div className="flex items-center gap-2">
              {section !== "home" && (
                <Button type="button" variant="ghost" size="icon" className="shrink-0"
                  aria-label="Regresar" title="Regresar" onClick={() => go(parent)}>
                  <ArrowLeft className="size-5" />
                </Button>
              )}
              <h1>{section === "home" ? `Resumen de ${name}` : selected[2]}</h1>
            </div>
          </div>
          {section !== "home" && (
            <Button type="button" variant="ghost" size="icon" className="ml-auto shrink-0"
              aria-label="Cerrar apartado" title="Cerrar apartado" onClick={() => go("home")}>
              <X className="size-5" />
            </Button>
          )}
          {section === "home" && appearance?.coverImage ? (
            <img
              src={appearance.coverImage}
              alt={`Portada de ${name}`}
              className="seller-heading-cover"
            />
          ) : null}
        </div>
        <div className="space-y-4">
          {section === "home" && showStoreLink && shareCard}
          {children}
        </div>
      </main>
      <Dialog open={qr} onOpenChange={setQr}>
        <DialogContent className="max-w-sm text-center">
          <DialogHeader>
            <DialogTitle>QR de tu tienda</DialogTitle>
            <DialogDescription>El cliente puede escanearlo para abrir tu tienda.</DialogDescription>
          </DialogHeader>
          {qrData ? (
            <img src={qrData} alt="Código QR de la tienda" className="mx-auto w-64 rounded-xl" />
          ) : null}
          <Button asChild>
            <a href={qrData} download="tienda-ma2-qr.gif">
              Descargar QR
            </a>
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function SalesMetrics({summary,clients,onNavigate}:{summary:Summary;clients:number;onNavigate:(section:NavigationTarget)=>void}) {
  const daily = summary.daily;
  const weekTotal = daily.reduce((s, d) => s + d.total, 0);
  const metrics = [
    {
      label: "💰 Vendido hoy",
      value: money(daily.at(-1)?.total || 0),
      detail: `${daily.at(-1)?.count || 0} entregas registradas`,
      section: "finance",
      tone: "aqua",
    },
    {
      label: "📈 Últimos 7 días",
      value: money(weekTotal),
      detail: `${daily.reduce((s, d) => s + d.count, 0)} entregas registradas`,
      section: "finance",
      tone: "",
    },
    {
      label: "🧾 Ventas del mes",
      value: money(summary.revenue),
      detail: `${summary.sales} entregas registradas · ${summary.salesWithoutPrice} sin precio`,
      section: "finance",
      tone: "",
    },
    {
      label: "💵 Ganancia estimada del mes",
      value: summary.marginSales ? money(summary.margin) : "Sin datos",
      detail: `${summary.marginSales} ventas con costo y precio · no incluye gastos`,
      section: "finance",
      tone: "",
    },
    {
      label: "👥 Clientes registrados",
      value: clients,
      detail: "Contactos en tu panel de atención",
      section: "clients",
      tone: "",
    },
    {
      label: "📦 Unidades en stock",
      value: summary.available,
      detail: "Disponibles para entregar",
      section: "inventory",
      tone: "",
    },
  ] as const;
  return (
      <div className="seller-metrics">
        {metrics.map((m) => (
          <button
            className={`seller-metric ${m.tone}`}
            key={m.label}
            onClick={() => onNavigate(m.section)}
          >
            <span>{m.label}</span>
            <strong>{m.value}</strong>
            <small>{m.detail}</small>
          </button>
        ))}
      </div>
  );
}
export function SellerHome({summary,records,onNavigate,onPlatform}:{summary:Summary;records:OpsRecord[];onNavigate:(section:NavigationTarget)=>void;onPlatform:(platform:{key:string;platform:string})=>void}) {
  const activeReports = records.filter(record => record.module === "reports" && record.status !== "resolved").length;
  const todaySales = summary.daily.at(-1);
  const lowStock=groupPlatforms(summary.platforms,plan=>plan.platform).filter(({items})=>items.some(plan=>plan.available<=summary.minimumPerPlatform)).sort((a,b)=>a.name.localeCompare(b.name,"es"));
  const fresh = summary.backup.lastAttempt &&
    Date.now() - Date.parse(summary.backup.lastAttempt) <= 36 * 60 * 60 * 1000;
  const backup = summary.backup.status === "failed" ? { label: "Falló", dot: "bg-red-500" }
    : summary.backup.status === "completed" && fresh ? { label: "Completo", dot: "bg-emerald-500" }
      : { label: summary.backup.status === "unavailable" ? "Sin conexión" :
          summary.backup.status === "completed" ? "Sin confirmación reciente" : "Por confirmar", dot: "bg-amber-500" };
  return <div className="space-y-4">
      <div className="flex justify-end">
        <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className={`size-2 rounded-full ${backup.dot}`}/>
          Respaldo · {backup.label}
        </span>
      </div>
      {summary.backup.status === "failed" && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          Falló el respaldo automático más reciente.
        </p>
      )}
      <div className="seller-grid items-start">
        <details className="seller-disclosure">
          <summary className="text-sm font-semibold">
            <span className="flex-1">Stock bajo · sugerencias de compra</span>
            <span className="seller-badge">{lowStock.length}</span>
          </summary>
          <div className="seller-disclosure-body">
            {lowStock.length ? lowStock.map(({ name, items }) => {
              const total = items.reduce((count, plan) => count + plan.available, 0);
              return <details className="seller-disclosure" key={name}>
                <summary>
                  <StockPlatformMark name={name} />
                  <span className="min-w-0 flex-1">{name}</span>
                  <span className="text-xs text-muted-foreground">{total ? total + (total === 1 ? " disponible" : " disponibles") : "Agotado"}</span>
                </summary>
                <div className="seller-disclosure-body">
                  {items.map(plan => {
                    const suggested=suggestedPurchaseQuantity(plan.available,summary.minimumPerPlatform);
                    return <button key={plan.key} type="button" onClick={() => onPlatform(plan)}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-muted">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${INVENTORY_DOT_CLASSES[inventoryTone(plan.available)]}`} />
                      <span className="min-w-0 flex-1">{plan.platform}</span>
                      <span className="text-xs text-muted-foreground">{plan.available || "Agotado"}</span>
                      <span className={suggested?"text-xs font-semibold":"text-xs text-muted-foreground"}>
                        {suggested ? `Reponer ${suggested}` : `Mínimo ${summary.minimumPerPlatform}`}
                      </span>
                    </button>;
                  })}
                </div>
              </details>;
            }) : (
              <p className="text-sm text-muted-foreground">No hay servicios en nivel de alerta.</p>
            )}
          </div>
        </details>
        <section className="seller-card">
          <h2 className="font-bold">Resumen del día</h2>
          <p className="mt-2 text-sm">Entregas de inventario hoy <b>{todaySales?.count || 0}</b> · {money(todaySales?.total || 0)}</p>
          <h3 className="mt-3 text-sm font-semibold">Pendientes</h3>
          <div className="mt-3 space-y-3">
            {[
              ["orders", "Pedidos pendientes", summary.pending],
              ["expiry", "Renovaciones hoy", summary.renewToday],
              ["expiry", "Próximos 7 días", summary.renewUpcoming],
              ["reports", "Garantías e incidencias", activeReports],
              ["reports", "Reposiciones de stock", summary.replacements],
            ].map(([s, l, v]) => (
              <button
                key={String(l)}
                onClick={() => onNavigate(s as NavigationTarget)}
                className="flex w-full justify-between text-sm"
              >
                <span>{l}</span>
                <b>{v}</b>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>;
}
export function SellerWorkspace() {
  const store = useCatalogStore();
  const [section, setSection] = useState<Section>("home");
  const [records, setRecords] = useState<OpsRecord[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("main");
  const [inventoryView,setInventoryView]=useState<"stock"|"deliveries"|"vigencias"|"combos"|"closed">("stock");
  const [selectedSupportId,setSelectedSupportId]=useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [stockPlatformFilter, setStockPlatformFilter] = useState<{ key: string; platform: string } | null>(null);
  const [assignClient, setAssignClient] = useState<OpsRecord | null>(null);
  const [addStock, setAddStock] = useState(false);
  const [walletClient, setWalletClient] = useState("");
  const [design, setDesign] = useState(normalizeAppearance({}));
  const [savedDesign,setSavedDesign]=useState(normalizeAppearance({}));
  const [uploading, setUploading] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    const result = await Promise.allSettled([
      opsLoad({ data: { code: getSavedCode() } }),
      adminDashboard({ data: { code: getSavedCode() } }),
    ]);
    if (result[0].status === "fulfilled") {
      setRecords(result[0].value.records);
      setEntries(result[0].value.entries);
    } else setError(errorText(result[0].reason));
    if (result[1].status === "fulfilled") setSummary(result[1].value);
    else {
      const message = errorText(result[1].reason);
      setError((e) => [e, message].filter(Boolean).join(" · "));
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    document.body.classList.add("seller-mode");
    void load();
    const focus = () => {
      void load();
    };
    window.addEventListener("focus", focus);
    return () => {
      document.body.classList.remove("seller-mode");
      window.removeEventListener("focus", focus);
    };
  }, [load]);
  useEffect(() => {
    void mainAppearanceLoad().then(a=>{setDesign(a);setSavedDesign(a);}).catch(()=>toast.error("No se pudo cargar la apariencia"));
  }, []);
  const navigate = (s: NavigationTarget) => {
    setSection(s==="expiry"||s==="combos"?"inventory":s);
    setInventoryView(s==="expiry"?"deliveries":s==="combos"?"combos":"stock");
    setTab(s==="expiry"?"delivered":"main");
    setSelectedOrderId(null);
    setAddStock(false);
    setAssignClient(null);
    setStockPlatformFilter(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const changeInventoryView=(view:typeof inventoryView)=>{
    setInventoryView(view);setTab("main");setSelectedOrderId(null);setAssignClient(null);setStockPlatformFilter(null);setAddStock(false);
  };
  const assign = (id: string) => { const client = records.find(r => r.id === id && r.module === "clients" && r.status === "active"); if (!client) return toast.error("El cliente no está disponible. Actualiza clientes e inténtalo de nuevo."); navigate("inventory"); setAssignClient(client); };
  const resource = (module: Module,subset=records) => (
    <ResourcePanel
      key={module}
      module={module}
      records={subset}
      entries={entries}
      reload={load}
      onAssign={assign}
      onWallet={(id) => {
        setWalletClient(id);
        navigate("wallet");
      }}
    />
  );
  const sectionLinks = (group: "clients" | "extras") => (
    <div className="grid grid-cols-2 gap-2">
      {NAV_GROUPS.find((item) => item.main === group)?.children.map((id) => (
        <Button key={id} variant="outline" size="sm" className="h-auto min-h-10 whitespace-normal"
          onClick={() => navigate(id)}>{SECTIONS.find((section) => section[0] === id)?.[2]}</Button>
      ))}
    </div>
  );
  const orderTabs = <div className="ma2-order-tabs gap-1.5" role="group" aria-label="Estado de pedidos">{([["main","Pendientes",ClipboardList],["delivered","Entregados",PackageCheck],["closed","Cancelados",ArchiveX]] as const).map(([key,label,Icon])=><Button key={key} type="button" className="h-auto min-h-14 min-w-0 flex-col gap-1 rounded-xl px-1 py-2 text-xs font-semibold" variant={tab===key?"default":"outline"} aria-pressed={tab===key} onClick={()=>{setSelectedOrderId(null);setTab(key);}}><Icon className="size-4"/>{label}</Button>)}</div>;
  const orderPanel = <ResourcePanel module="requests" records={records.filter(r=>r.module!=="requests"||(!r.data.comboStockIds&&(tab==="delivered"?r.status==="completed":tab==="closed"?r.status==="cancelled":["pending","in_progress"].includes(r.status))))} entries={entries} reload={load} renderRows={(manualRows,addManual)=>{
    const unifiedOrders=(webRows:import("@/components/customer/web-orders").WebOrderRow[]=[],refreshWeb?:()=>Promise<void>,webError="")=><CyberDocsOrdersDialog key={tab+":"+(selectedOrderId||"all")} embedded initialSelectedId={selectedOrderId} stage={tab==="delivered"?"deliveries":tab==="closed"?"closed":"orders"} navigation={orderTabs} webRows={webRows} manualRows={manualRows} onAddManual={tab==="main"?addManual:undefined} onOpenStock={()=>navigate("inventory")} refreshWeb={async()=>{await Promise.all([load(),refreshWeb?.()]);}} webError={webError} onStageChange={(id,stage)=>{setSelectedOrderId(id);setTab(stage==="deliveries"?"delivered":stage==="closed"?"closed":"main");void load();}}/>;
    return (tab==="main"||tab==="delivered")?<WebOrders key={tab} stage={tab==="delivered"?"deliveries":"orders"} renderRows={unifiedOrders} onOpenOrder={(id,delivered)=>{setSelectedOrderId(id);setTab(delivered?"delivered":"main");}}/>:unifiedOrders();
  }}/>;
  const renewalConfig=records.find(r=>r.module==="config"&&r.status==="active")?.data;
  const inventoryHistory = (scope: "deliveries" | "vigencias" | "closed", webRows?: import("@/components/customer/web-orders").WebOrderRow[]) => (
    <StockInsights key={scope} scope={scope} webRows={webRows} comboRecords={records.filter(r=>r.module==="requests"&&r.status==="completed"&&Boolean(r.data.comboStockIds))} manualRecords={records.filter(r=>r.module==="requests"&&r.status==="completed"&&!r.data.comboStockIds)} clients={records.filter(r=>r.module==="clients")} onShowClosed={()=>changeInventoryView("closed")} limits={renewalLimits(renewalConfig?.renewalRedDays,renewalConfig?.renewalYellowDays)} onChanged={()=>void load()}/>
  );
  const deliveryHistory = <WebOrders stage="deliveries" onOpenOrder={()=>{}} renderRows={(webRows, _refresh, error) => <>
    {error && <p role="alert" className="seller-error">{error}</p>}
    {inventoryHistory("deliveries", webRows)}
  </>} />;
  let content: ReactNode;
  if (section === "home")
    content = (
    <div className="space-y-4">
      <QuickFinance openFinance={() => navigate("finance")} />
      {summary && (
      <SellerHome
        summary={summary}
        records={records}
        onNavigate={navigate}
        onPlatform={(platform) => { navigate("inventory"); setStockPlatformFilter(platform); }}
      />
    )}</div>);
  else if (section === "shop") content = <ProductPricing/>;
  else if (section === "web-shops") content = <MenusDialog embedded />;
  else if (section === "orders")
    content = tab === "delivered"
      ? <div className="space-y-3">{orderTabs}{deliveryHistory}</div>
      : orderPanel;
  else if (section === "inventory") content = <div className="space-y-3"><div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Inventario">{([['stock','Stock'],['deliveries','Entregas y vigencias']] as const).map(([key,label])=>{const Icon={stock:Boxes,deliveries:PackageCheck}[key];const active=inventoryView===key||(key==="stock"&&inventoryView==="combos");return <Button type="button" key={key} variant={active?"default":"outline"} className="h-auto min-h-14 min-w-0 flex-col gap-1 rounded-xl px-1 py-2 text-xs font-semibold sm:flex-row sm:text-sm" aria-pressed={active} onClick={()=>changeInventoryView(key)}><Icon className="size-4 shrink-0" aria-hidden="true"/>{label}</Button>;})}</div>
      {inventoryView==="stock"&&<>
      <StockManagerDialog key={assignClient?.id || stockPlatformFilter?.key || String(addStock)} embedded compact initialPlatform={stockPlatformFilter} autoAdd={addStock} initialTab="available" onShowClosed={()=>changeInventoryView("closed")} onDelivered={()=>{changeInventoryView("deliveries");void load();}} initialClient={assignClient ? {id:assignClient.id,name:assignClient.title,whatsapp:assignClient.data.whatsapp || "",email:assignClient.data.email||"",clientReference:assignClient.clientReference} : undefined} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={()=>changeInventoryView("combos")}><Layers className="mr-1 size-4"/>Combos</Button>
        <Button variant="outline" size="sm" onClick={()=>navigate("shop")}>Productos y precios</Button>
      </div>
      </>}
      {inventoryView==="combos"?<StockComboPlanner records={records} onDelivered={()=>{changeInventoryView("deliveries");void load();}}/>:inventoryView==="deliveries"?deliveryHistory:inventoryView!=="stock"&&inventoryHistory(inventoryView)}
    </div>;
  else if (section === "pos") content = <Suspense fallback={<p role="status">Cargando Caja…</p>}><PosPanel /></Suspense>;
  else if (section === "calculator") content = <Suspense fallback={<p role="status">Cargando calculadora…</p>}><CostCalculator /></Suspense>;
  else if (section === "finance") content = <FinancePanel summaryContent={<>{summary&&<SalesMetrics summary={summary} clients={records.filter(r=>r.module==="clients").length} onNavigate={navigate}/>}<details className="seller-disclosure"><summary>Consultar ventas registradas</summary><div className="seller-disclosure-body"><StockInsights sales showSummary={false}/></div></details></>} />;
  else if (section === "wallet")
    content = (
      <div className="space-y-5">
        <RechargePanel records={records} onChanged={load} />
        <details className="seller-card">
          <summary className="cursor-pointer font-semibold">Recargas y ajustes manuales</summary>
          <div className="mt-4">
            <WalletPanel
              key={walletClient}
              records={records}
              entries={entries}
              reload={load}
              initialClient={walletClient}
            />
          </div>
        </details>
      </div>
    );
  else if (section === "credit")
    content = (
      <WalletPanel
        key={section + walletClient}
        records={records}
        entries={entries}
        reload={load}
        initialClient={walletClient}
        debt={section === "credit"}
      />
    );
  else if (section === "reports")
    content = (
      <div className="space-y-3">
        <div className="seller-tabs" aria-label="Soporte">
          <button type="button" className={tab === "main" ? "active" : ""} aria-pressed={tab === "main"}
            onClick={() => setTab("main")}>Cuentas reportadas</button>
          <button type="button" className={tab==="customer"?"active":""} aria-pressed={tab==="customer"} onClick={()=>setTab("customer")}>Reportes de clientes</button>
          <button type="button" className={tab === "settings" ? "active" : ""} aria-pressed={tab === "settings"}
            onClick={() => setTab("settings")}>Ajustes</button>
        </div>
        {tab === "settings" ? <div className="space-y-3"><ReportSettingsPanel /><ReportVisualHelpEditor /></div> : tab === "customer" ? resource("reports",records.filter(r=>!r.supportStockId)) : <SupportPanel records={records} initialId={selectedSupportId} reload={load}/>}
      </div>
    );
  else if (section === "questions")
    content = (
      <>
        <div className="seller-tabs">
          <button className={tab === "main" ? "active" : ""} onClick={() => setTab("main")}>
            Consultas
          </button>
          <button className={tab === "faq" ? "active" : ""} onClick={() => setTab("faq")}>
            Preguntas frecuentes
          </button>
        </div>
        {resource(tab === "main" ? "questions" : "faq")}
      </>
    );
  else if (section === "clients")
    content = (
      <div className="space-y-4">
        <details className="seller-disclosure">
          <summary className="text-sm font-semibold">Opciones de clientes</summary>
          <div className="seller-disclosure-body">{sectionLinks("clients")}</div>
        </details>
        <UnifiedClients records={records} entries={entries} reload={load} onAssign={assign} onWallet={id=>{setWalletClient(id);navigate("wallet");}}/>
      </div>
    );
  else if (section === "gallery")
    content = (
      <div className="seller-card">
        <GalleryContents />
      </div>
    );
  else if (section === "games" || section === "memory")
    content = <GamesPanel key={section} memory={section === "memory"} />;
  else if (section === "appearance")
    content = (
      <div className="seller-card space-y-4">
        <p className="text-sm text-muted-foreground">Elige una temática en Temporada y guarda para aplicarla al panel, la tienda y la cuenta de cliente.</p>
        <AppearanceEditor value={design} onChange={setDesign} onBusyChange={setUploading} />
        <Button
          disabled={uploading}
          onClick={async () => {try{setUploading(true);const a=await mainAppearanceSave({data:{code:getSavedCode(),appearance:design}});setSavedDesign(a);setDesign(a);toast.success("Apariencia actualizada en MA²");}catch(e){toast.error(errorText(e));}finally{setUploading(false);}}}
        >
          Guardar portada y diseño
        </Button>

      </div>
    );
  else if (section === "settings")
    content = (
      <div className="space-y-3">
        <NotificationsDialog embedded />
        {([
          ["Cuenta de administración", <AdminBar showCatalogTools={false} showLogout={false} />],
          ["Sistema", <SystemStatusDialog />],
          ["Contacto, mensajes y semáforo de vigencias", resource("config")],
        ] as const).map(([label, body]) => (
          <details key={label} className="seller-disclosure">
            <summary className="text-sm font-semibold">{label}</summary>
            <div className="seller-disclosure-body">{body}</div>
          </details>
        ))}
        <Button type="button" variant="secondary" onClick={store.logout}>Cerrar sesión</Button>
      </div>
    );
  else if (section === "methods") content = <MethodsDialog embedded />;
  else if (section === "extras") content = <div className="seller-card">{sectionLinks("extras")}</div>;
  else if (section === "subscription")
    content = (
      <div className="seller-card space-y-4">
        <h3 className="font-bold">Planes de tus tiendas</h3>
        <p className="text-sm text-muted-foreground">
          Configura planes, instrucciones de pago, demos y solicitudes de contratación. La
          activación de pagos se confirma desde tu panel.
        </p>
        <SalesDialog />
      </div>
    );
  else content = resource(section as Module);
  return (
    <ReportAccountProvider onReported={id=>{setSelectedSupportId(id);navigate("reports");void load();}}>
    <SellerLayout
      section={section}
      appearance={savedDesign}
      onSection={navigate}
      name="MA²"
      shareUrl={`${typeof window!=="undefined"?window.location.origin:"https://martgor.shop"}${mainStoreLink()}`}
      dark={store.prefs.themeMode === "oscuro"}
      onTheme={() =>
        store.setPrefs({ themeMode: store.prefs.themeMode === "oscuro" ? "claro" : "oscuro" })
      }
      onLogout={store.logout}
      onNotifications={() => {
        navigate("orders");
        setTab("main");
      }}
    >
      {error ? (
        <div role="alert" className="seller-error">
          <p>{error}</p>
          <Button variant="outline" disabled={busy} onClick={() => void load()}>
            Reintentar carga
          </Button>
        </div>
      ) : null}
      {busy && !summary && records.length === 0 ? (
        <p className="seller-loading" role="status">
          Cargando tu panel…
        </p>
      ) : null}
      <div className="seller-content" key={section}>
        {content}
      </div>
    </SellerLayout>
    </ReportAccountProvider>
  );
}
