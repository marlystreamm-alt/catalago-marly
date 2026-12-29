import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { MainStockPlatformImages, StockPlatformMark } from "@/components/workspace/stock-platform-mark";
import { DeliveryDates } from "@/components/workspace/delivery-dates";
import { REPORT_CONFIRMATION_VERSION, REPORT_CONFIRMATIONS, emptyReportConfirmations, reportIncidentDetails, reportIncidentOptions, validFailureDate, type ReportIncident } from "@/lib/reports/customer-intake";
import { businessToday } from "@/lib/stock/duration";
import { deliveryDateLabel as reportDateLabel } from "@/lib/stock/delivery-sort";
import { StoreSignInFields, StoreSignInLayout } from "./store-sign-in";
import { ReportVisualGuide } from "./report-visual-guide";
import { PlatformSignInGuide } from "./platform-sign-in-guide";
import { StoreInvitation } from "@/components/sales/store-invitation";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Menu,
  X,
  Home,
  ShoppingBag,
  Wallet,
  Package,
  LifeBuoy,
  Bell,
  History,
  User,
  LogOut,
  Copy,
  FileText,
  Flag,
  KeyRound,
  ExternalLink,
  Mail,
  PlayCircle,
  ShieldCheck,
  Eye,
  EyeOff,
  Moon,
  Sun,
  CalendarDays,
  ImagePlus,
  Info,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { adminSessionLogout, adminSessionValidate } from "@/lib/admin-session.functions";
import { clearCode } from "@/lib/notify/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetDescription} from "@/components/ui/sheet";
import {useIsMobile} from "@/hooks/use-mobile";
import {useMa2Appearance} from "@/hooks/use-ma2-appearance";
import { StoreNotices } from "@/components/workspace/store-notices";
import { Storefront, ProductCover, ProductSpecs } from "@/components/customer/storefront";
import {storefrontLoad} from "@/lib/customer/storefront.functions";
import { prepareGalleryImage } from "@/lib/gallery/image";
import { AccessLoading } from "@/components/customer/access-loading";
import { BusinessCover } from "@/components/catalog/business-cover";
import { appearanceStyle, normalizeAppearance } from "@/lib/appearance/theme";
import { reportAvailability, reportClosedMessage } from "@/lib/reports/settings";
import { copyText } from "@/lib/browser/clipboard";
import { mainStoreLink, type MainStoreView } from "@/lib/catalog/links";
import { pricingKey } from "@/lib/customer/pricing";
import { groupProducts } from "@/lib/customer/group-products";
import { money, phoneNumber, STATUS, validWhatsApp } from "@/lib/workspace/model";
import {customerIdentityOptions,customerRequestRecovery} from "@/lib/customer/identity.functions";
import {isManagedAccessEmail} from "@/lib/customer/identity-policy";
import {
  customerBootstrap,
  customerSignUp,
  customerSignIn,
  customerSignOut,
  customerLoad,
  customerProducts,
  customerBuy,
  customerDelivery,
  customerComboDelivery,
  customerWebDelivery,
  customerSubmit,
  customerChangePassword,
  customerDocument,
} from "@/lib/customer/customer.functions";
const CustomerOnboarding = lazy(() => import("./customer-onboarding").then(module => ({ default: module.CustomerOnboarding })));
const CustomerRecharge = lazy(() => import("@/components/recharges/customer-recharge").then(module => ({ default: module.CustomerRecharge })));

type View = Awaited<ReturnType<typeof customerLoad>>;
type Product = Awaited<ReturnType<typeof customerProducts>>[number];
const err = (e: unknown) => (e instanceof Error ? e.message : "No se pudo completar la operación");
const tabs = [
  ["inicio", "Inicio", Home],
  ["tienda", "Tienda", ShoppingBag],
  ["saldo", "Recargar saldo", Wallet],
  ["compras", "Mis compras", Package],
  ["reportes", "Reportes", LifeBuoy],
  ["ayuda", "Ayuda", LifeBuoy],
  ["avisos", "Avisos", Bell],
  ["movimientos", "Movimientos", History],
  ["cuenta", "Mi cuenta", User],
] as const;
export function CustomerStore({ slug, initialView = "inicio", initialQuery = "", initialSku = "" }: { slug: string; initialView?: MainStoreView; initialQuery?: string; initialSku?:string }) {
  const isMobile=useIsMobile();
  const [dark,setDark]=useState(false);
  useEffect(()=>{try{setDark(window.localStorage.getItem("ma2-buyer-theme")==="dark");}catch{}},[]);
  useEffect(()=>{const root=document.documentElement;const previous=root.classList.contains("dark");root.classList.toggle("dark",dark);return()=>{root.classList.toggle("dark",previous);};},[dark]);
  const toggleTheme=()=>{const next=!dark;setDark(next);try{window.localStorage.setItem("ma2-buyer-theme",next?"dark":"light");}catch{}};
  const [shop, setShop] = useState<Awaited<ReturnType<typeof customerBootstrap>>["shop"] | null>(null),
    [data, setData] = useState<View | null>(null),
    [tab, setTabState] = useState<string>(initialView),
    [menu, setMenu] = useState(false),
    [mode, setMode] = useState("login"),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [fatal, setFatal] = useState("");
  const currentTab=useRef<string>(initialView);
  const navigationHistory=useRef<string[]>([]);
  const setTab=useCallback((next:string)=>{if(next===currentTab.current)return;navigationHistory.current.push(currentTab.current);currentTab.current=next;setTabState(next);},[]);
  const [showLoginPassword,setShowLoginPassword]=useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoverySent, setRecoverySent] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [identityOptions,setIdentityOptions]=useState({google:false,email:false});
  useEffect(()=>{if(slug!=="ma2")return;let active=true;void (async()=>{const v=await customerIdentityOptions().catch(()=>({google:false,email:true}));const google=v.google||await (await import("@/lib/customer/identity-client")).customerGoogleAvailable();if(active)setIdentityOptions({...v,google});})();return()=>{active=false;};},[slug]);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [wa, setWa] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [currentPassword, setCurrentPassword] = useState("");
  const [products, setProducts] = useState<Product[]>([]),
    [productsError, setProductsError] = useState(""),
    [query, setQuery] = useState(initialQuery),
    [sku,setSku]=useState(initialSku),
    [kind, setKind] = useState("all"),
    [ledger, setLedger] = useState("all");
  const [delivery, setDelivery] = useState<
      Awaited<ReturnType<typeof customerDelivery | typeof customerWebDelivery>> | null
    >(null),
    [showPassword, setShowPassword] = useState(false),
    [reportTitle, setReportTitle] = useState(""),
    [reportMessage, setReportMessage] = useState(""),
    [reportOrder, setReportOrder] = useState(""),
    [reportEvidence, setReportEvidence] = useState(""),
    [evidenceLoading, setEvidenceLoading] = useState(false),
    [reportKind, setReportKind] = useState<"reports" | "questions" | "requests">("reports");
  const reportUpload = useRef(0);
  const [failureDate, setFailureDate] = useState(businessToday);
  const [reportIncident, setReportIncident] = useState<ReportIncident | "">("");
  const [reportConfirmations, setReportConfirmations] = useState(emptyReportConfirmations);
  useEffect(() => {
    reportUpload.current += 1;
    setEvidenceLoading(false);
    setFailureDate(businessToday());
    setReportIncident("");
    setReportConfirmations(emptyReportConfirmations);
    setReportEvidence("");
  }, [reportOrder, reportKind]);
  const requests = useRef(new Map<string, string>());
  useMa2Appearance(shop?.appearance);
  const load = useCallback(async () => {
    try {
      const d = await customerLoad({ data: { slug } });
      setData(d);
      setShop(d.shop);
      setError("");
      if (d.mustChange) setTab("cuenta");
    } catch (e) {
      setData(null);
      setDelivery(null);
      setError(err(e));
    } finally {
      setLoading(false);
    }
  }, [slug]);
  useEffect(() => {
    let active = true;
    setShop(null);
    setData(null);
    setDelivery(null);
    setProducts([]);
    setLoading(true);
    setFatal("");
    setError("");
    void customerBootstrap({ data: { slug } })
      .then(({ shop: currentShop, customer, sessionError }) => {
        if (!active) return;
        setShop(currentShop);
        setData(customer);
        setError(sessionError);
        if (customer?.mustChange) setTab("cuenta");
      })
      .catch((error) => { if (active) setFatal(err(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug, setTab]);
  const loadProducts = useCallback(async () => {
    try {
      setProducts(await customerProducts({ data: { slug } }));
      setProductsError("");
    } catch (e) {
      setProductsError(err(e));
    }
  }, [slug]);
  const [catalogImages,setCatalogImages]=useState<Record<string,string>>({});
  const [catalogWarranty,setCatalogWarranty]=useState<Record<string,number>>({});
  useEffect(()=>{if(slug!=="ma2"||!data||data.mustChange||tab!=="tienda"||!sku)return;let active=true;void storefrontLoad().then(result=>{if(active){setCatalogImages(Object.fromEntries(result.products.map(p=>[p.key,p.image])));setCatalogWarranty(Object.fromEntries(result.products.map(p=>[p.key,p.warrantyDays])));}}).catch(()=>{});return()=>{active=false;};},[slug,Boolean(data),data?.mustChange,data?.priceTier,tab,sku]);
  useEffect(() => {
    if (data && !data.mustChange && (tab === "tienda" || tab === "inicio")) void loadProducts();
  }, [Boolean(data), data?.mustChange, data?.priceTier, tab, loadProducts]);
  useEffect(()=>{
    if(!data)return;
    const refresh=()=>{void load();if(tab==="tienda"||tab==="inicio")void loadProducts();};
    window.addEventListener("focus",refresh);return ()=>window.removeEventListener("focus",refresh);
  },[Boolean(data),tab,load,loadProducts]);
  const [canReturnToPanel, setCanReturnToPanel] = useState(false);
  useEffect(() => {
    if (slug !== "ma2") return;
    let active = true;
    let token = "";
    try { token = window.localStorage.getItem("ma2-admin-session-v2") || ""; }
    catch { return; }
    if (token) {
      void adminSessionValidate({ data: { token } }).then(result => {
        if (active) setCanReturnToPanel(result.valid);
      }).catch(() => undefined);
    }
    return () => { active = false; };
  }, [slug]);
  const supportNumber = shop?.whatsapp && validWhatsApp(shop.whatsapp) ? phoneNumber(shop.whatsapp) : "";
  const support = supportNumber ? `https://wa.me/${supportNumber}?text=${encodeURIComponent(`Hola, necesito ayuda con mi cuenta de ${shop?.name}.`)}` : "";
  function openRecovery(message = "") {
    setRecoveryEmail("");
    setRecoverySent(false);
    setRecoveryError("");
    setRecoveryNotice(message);
    setRecoveryOpen(true);
  }
  const action = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(err(e));
      toast.error(err(e));
    } finally {
      setBusy(false);
    }
  };
  const buy = async (p: Product) => {
    if(data && Math.round(data.balance*100)<p.priceCents){toast.error("Saldo insuficiente para comprar este servicio.");return;}
    if (
      !data ||
      busy ||
      !confirm(`¿Confirmas comprar ${p.name} por ${money(p.priceCents / 100)} de tu saldo?`)
    )
      return;
    await action(async () => {
      const key = p.id + ":" + p.priceCents;
      let requestId = requests.current.get(key);
      if (!requestId) {
        requestId = crypto.randomUUID();
        requests.current.set(key, requestId);
      }
      const r = await customerBuy({
        data: { slug, stockId: p.id, priceCents: p.priceCents, requestId },
      });
      await load();
      await loadProducts();
      setTab("compras");
      setDelivery(await customerDelivery({ data: { slug, orderId: r.id } }));
      toast.success("Compra confirmada. Tu entrega está en Mis compras.");
    });
  };
  const closeSection=()=>{setSku("");setQuery("");setKind("all");setError("");setMenu(false);navigationHistory.current=[];currentTab.current="inicio";setTabState("inicio");window.scrollTo({top:0});};
  const backSection=()=>{if(tab==="tienda"&&sku){setSku("");setQuery("");setKind("all");setError("");return;}const previous=navigationHistory.current.pop()??"inicio";currentTab.current=previous;setTabState(previous);setSku("");setQuery("");setError("");setMenu(false);window.scrollTo({top:0});};
  const productGrid = (list: Product[], limit?: number) => (
    <div className="ma2-shop-grid">
      {groupProducts(list).slice(0, limit).map(({product: p, count}) => (
        <article key={p.id} className="seller-card ma2-shop-card flex min-w-0 flex-col gap-3">
          <ProductCover name={p.name} image={catalogImages[pricingKey(p.name,p.kind,p.months)]}/>
          <h3 className="ma2-shop-title ma2-card-name">{p.name}</h3>
          {slug==="ma2"?<ProductSpecs kind={p.kind} months={p.months} warrantyDays={catalogWarranty[pricingKey(p.name,p.kind,p.months)]}/>:<div className="ma2-card-plan"><span className="ma2-card-plan-label">{p.type} · {p.months} {p.months===1?"mes":"meses"}</span></div>}
          {p.expiresOn&&<p className="text-xs text-muted-foreground">Vence {p.expiresOn}</p>}
          <p className="ma2-card-delivery">Entrega inmediata · {count} disponible{count === 1 ? "" : "s"}</p>
          <strong className="ma2-shop-price mt-auto text-primary">{money(p.priceCents / 100)}</strong>
          <button type="button" className="ma2-shop-action ma2-card-action rounded-xl bg-primary text-primary-foreground disabled:opacity-50" disabled={busy || Boolean(data?.mustChange)} onClick={() => void buy(p)}>Comprar</button>
        </article>
      ))}
    </div>
  );
  const [reportTime, setReportTime] = useState(() => new Date());
  useEffect(() => {
    if (tab !== "reportes" || !data?.reportSettings) return;
    setReportTime(new Date());
    const interval = window.setInterval(() => setReportTime(new Date()), 1000 * 15);
    return () => window.clearInterval(interval);
  }, [tab, data?.reportSettings]);
  const mainReport = Boolean(shop && !shop.id && tab === "reportes");
  const reporting = mainReport || reportKind === "reports";
  const reportServices = mainReport ? (data?.reportableServices ?? []) : [
    ...(data?.orders ?? []), ...(data?.webOrders ?? []).filter(order => !["cancelled", "rejected"].includes(order.status)),
  ];
  const reportService = reportServices.find(order => order.id === reportOrder);
  const serviceTitle = reportService?.title ?? "";
  const incidentOptions = reportIncidentOptions(serviceTitle);
  const validReport = reportIncident !== "" && incidentOptions.includes(reportIncident) &&
    validFailureDate(failureDate, businessToday()) && Boolean(reportEvidence) &&
    Object.values(reportConfirmations).every(Boolean) && (mainReport ? Boolean(reportService) : Boolean(reportOrder) || reportTitle.trim().length >= 2) && (reportIncident !== "other" || reportMessage.trim().length >= 2);
  const reportSettings = reporting ? data?.reportSettings : null;
  const observationsLimit = mainReport ? 300 : 500;
  const reportWindow = reportSettings && reportAvailability(reportSettings, reportTime);
  const reportsClosed = reportWindow?.open === false;
  if (fatal)
    return (
      <main className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">Tienda no disponible</h1>
        <p role="alert" className="my-4">
          {fatal}
        </p>
        <Button asChild variant="outline">
          <a href="/">Volver al inicio</a>
        </Button>
      </main>
    );
  if (loading || !shop) return <AccessLoading/>;
  const renderClientMenu=()=>data?<nav className="ma2-client-menu space-y-1" aria-label="Panel de cliente"><div className="rounded-2xl bg-card border p-3 mb-4"><div className="flex items-center gap-2"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 font-bold text-primary">{data.name.slice(0,1).toUpperCase()}</span><div className="min-w-0"><strong className="block truncate">{data.name}</strong><span className="block truncate text-xs text-muted-foreground">{data.email}</span></div></div><p className="mt-3 text-xs text-muted-foreground">Saldo disponible</p><strong className="text-xl text-primary">{money(data.balance)}</strong></div><p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Mi cuenta</p>{tabs.filter(([key])=>!shop?.features || (key==="reportes"?shop.features.reports:key==="ayuda"?(shop.features.reports||shop.features.requests):key!=="avisos")).map(([key,label,Icon])=><button key={key} className={tab===key?"active":""} aria-current={tab===key?"page":undefined} disabled={data.mustChange&&key!=="cuenta"} onClick={()=>{setTab(key);if(key==="tienda"){setSku("");setQuery("");setKind("all");}if(key==="reportes")setReportKind("reports");if(key==="ayuda")setReportKind(shop?.features&&!shop.features.reports?"requests":"questions");setMenu(false);setError("");window.scrollTo({top:0,behavior:"instant"});}}><Icon className="size-4"/>{label}</button>)}{support && <a href={support} target="_blank" rel="noopener noreferrer"><LifeBuoy className="size-4"/> Ayuda por WhatsApp</a>}{shop?.slug === "ma2" && <StoreInvitation />}</nav>:null;
  return (
    <MainStockPlatformImages enabled={!shop.id && Boolean(data)}>
    <main
      className="buyer-app seller-app ma2-unified"
      style={appearanceStyle(normalizeAppearance(shop.appearance))}
      data-season={normalizeAppearance(shop.appearance).season}
    >
      <header className="buyer-top">
        <div className="flex min-w-0 items-center gap-3">
          {data && isMobile ? (
            <button
              className="seller-icon-button shrink-0"
              aria-label={menu ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          ) : null}
          {shop.logoUrl ? (
            <span className="seller-logo"><img className="h-full w-full object-contain" src={shop.logoUrl} alt="" /></span>
          ) : (
            <span className="seller-logo">{shop.id ? <ShoppingBag className="size-5" aria-hidden="true" /> : "MA²"}</span>
          )}
          <div className="min-w-0">
            <p className="buyer-header-label text-xs text-muted-foreground">{data ? data.priceTier === "reseller" ? "MI CUENTA · REVENDEDOR" : "MI CUENTA" : "BIENVENIDO"}</p>
            <h1 className="font-bold truncate">{shop.name}</h1>
          </div>
        </div>
        <div className="flex shrink-0 gap-1 items-center">
          {canReturnToPanel && <Button asChild variant="outline" size="sm">
            <a href="/?panel=1"><ArrowLeft /> <span>Mi panel</span></a>
          </Button>}
          <button type="button" className="seller-icon-button" aria-label={dark?"Activar modo claro":"Activar modo oscuro"} onClick={toggleTheme}>{dark?<Sun className="size-4"/>:<Moon className="size-4"/>}</button>
          {data ? (
            <>
              <button
                className="buyer-balance"
                onClick={() => {
                  setTab("saldo");
                  setMenu(false);
                }}
              >
                {money(data.balance)}
              </button>
              <button
                type="button"
                className="seller-exit"
                aria-label="Salir"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await customerSignOut({ data: { slug } });
                    setData(null);
                    setDelivery(null);
                    setReportEvidence("");
                    setReportMessage("");
                    setReportTitle("");
                    setReportOrder("");
                    setProducts([]);
                    setPassword("");
                    setShowLoginPassword(false);
                    setError("");
                    closeSection();
                  })
                }
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline ml-1">Salir</span>
              </button>
            </>
          ) : null}
        </div>
      </header>
      {!data ? (
        <StoreSignInLayout promo={<>
            <h2 className="text-3xl font-extrabold">Tu tienda digital</h2>
            <p className="text-muted-foreground">Compra servicios y consulta tus entregas desde tu cuenta.</p>
            <BusinessCover appearance={normalizeAppearance(shop.appearance)} name={shop.name} />
            {!shop.id && <StoreNotices />}
          </>}
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                if (mode === "register") {
                  const registration=await customerSignUp({ data: { slug, email, password, name, whatsapp: wa } });
                  if("verifyEmail" in registration && registration.verifyEmail){
                    setPassword("");openRecovery("Confirma tu correo. Solicita el enlace y elige tu contraseña definitiva.");return;
                  }
                } else {
                  const result = await customerSignIn({ data: { slug, email, password } });
                  if (!result.ok) {
                    setPassword("");
                    setShowLoginPassword(false);
                    openRecovery("verifyEmail" in result && result.verifyEmail ? "Verifica tu correo antes de consultar tus compras. Solicita el enlace." : "Llegaste al límite de 5 intentos. Recupera tu contraseña para volver a entrar.");
                    return;
                  }
                  if (result.role === "admin") {
                    try {
                      clearCode();
                      window.localStorage.setItem("ma2-admin-session-v2", result.token);
                    } catch {
                      await adminSessionLogout({ data: { token: result.token } });
                      throw new Error("Permite el almacenamiento del navegador para iniciar sesión.");
                    }
                    setPassword("");
                    window.location.assign("/?panel=1");
                    return;
                  }
                }
                if (!shop.id) {
                  const previous = window.localStorage.getItem("ma2-admin-session-v2");
                  window.localStorage.removeItem("ma2-admin-session-v2");
                  clearCode();
                  if (previous) await adminSessionLogout({ data: { token: previous } }).catch(() => undefined);
                }
                setPassword("");
                setShowLoginPassword(false);
                setConfirmation("");
                if(!shop.id&&initialView==="cuenta")setTab("inicio");
                await load();
              });
            }}
          >
            <h2 className="text-xl font-bold">{mode === "register" ? "Crea tu cuenta" : "Bienvenido de nuevo"}</h2>
            {mode === "register" ? (
              <>
                <label className="seller-field">
                  <span>Nombre y apellido</span>
                  <Input
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="seller-field">
                  <span>WhatsApp</span>
                  <Input
                    required
                    type="tel"
                    autoComplete="tel"
                    value={wa}
                    onChange={(e) => setWa(e.target.value)}
                  />
                </label>
              </>
            ) : null}
            <StoreSignInFields username={email} onUsername={setEmail} password={password}
              onPassword={setPassword} registration={mode === "register"} showPassword={showLoginPassword}
              onTogglePassword={() => setShowLoginPassword((value) => !value)} />
            {mode === "register" && (
              <p className="text-xs text-muted-foreground">Usa al menos 10 caracteres, con letras y números. Puedes mostrar la contraseña para revisarla.</p>
            )}
            {error && !/Inicia sesión|sesión terminó/i.test(error) ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button disabled={busy} className="w-full">
              {busy
                ? "Procesando…"
                : mode === "register"
                  ? "Crear cuenta y entrar"
                  : "Entrar"}
            </Button>
            {!shop.id ? <p className="text-center text-sm text-muted-foreground">¿Aún no tienes acceso? Solicita a MA² tu invitación personal para conservar el historial de tu ficha.</p> : <p className="text-center text-sm text-muted-foreground">{mode==="register"?"¿Ya tienes cuenta?":"¿Todavía no tienes cuenta?"} <button type="button" className="font-bold text-primary underline-offset-4 hover:underline" onClick={()=>{setMode(mode==="register"?"login":"register");setPassword("");setConfirmation("");setShowLoginPassword(false);setError("");}}>{mode==="register"?"Entrar":"Regístrate aquí"}</button></p>}
            {!shop.id && mode === "login" && (
              <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => openRecovery()}>
                Olvidé mi contraseña
              </Button>
            )}
            {!shop.id&&mode==="login"&&!isManagedAccessEmail(email)&&identityOptions.google&&<Button type="button" variant="outline" className="w-full" disabled={busy} onClick={()=>void action(async()=>{await (await import("@/lib/customer/identity-client")).startCustomerGoogle();})}>Continuar con Google</Button>}
            {!shop.id&&isManagedAccessEmail(email)&&<p className="text-xs text-muted-foreground">Acceso administrado por MA². Conserva tu correo y contraseña; para recuperar el acceso, contacta a soporte.</p>}
            {support && <a
              className="block text-sm text-primary underline"
              href={support}
              target="_blank"
              rel="noopener noreferrer"
            >
              ¿Necesitas ayuda? Contactar soporte
            </a>}
            {!shop.id && (
              <Button className="w-full" variant="outline" asChild>
                <StoreInvitation />
              </Button>
            )}
        </StoreSignInLayout>
      ) : (
        <div className="buyer-shell">
          {isMobile?<Sheet open={menu} onOpenChange={setMenu}><SheetContent side="left" className="ma2-client-drawer w-[85vw] max-w-sm overflow-y-auto p-4"><SheetHeader className="sr-only"><SheetTitle>Mi cuenta</SheetTitle><SheetDescription>Elige una sección de tu cuenta MA².</SheetDescription></SheetHeader>{renderClientMenu()}</SheetContent></Sheet>:<aside className="buyer-nav">{renderClientMenu()}</aside>}
          <section className="buyer-content">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="buyer-eyebrow">{shop.name}</p>
                <h2 className="text-2xl font-extrabold">
                  {tab === "inicio" ? `Hola, ${data.name}` : tabs.find((t) => t[0] === tab)?.[1]}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {tab!=="inicio"&&!data.mustChange&&<><Button type="button" variant="outline" size="icon" aria-label="Regresar" onClick={backSection}><ArrowLeft className="size-4"/></Button><Button type="button" variant="outline" size="icon" aria-label="Cerrar sección" onClick={closeSection}><X className="size-4"/></Button></>}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await load();
                    if (tab === "tienda") await loadProducts();
                  })
                }
              >
                Actualizar
              </Button>
              </div>
            </div>
            {error ? (
              <p role="alert" className="seller-error mb-4">
                {error}
              </p>
            ) : null}
            {!data.mustChange && <Suspense fallback={null}><CustomerOnboarding key={slug} slug={slug} section={tab} /></Suspense>}
            {tab === "inicio" ? (
              <>
                <div className="buyer-metrics ma2-client-metrics">
                  <article className="aqua">
                    <Wallet />
                    <span>Saldo disponible</span>
                    <strong>{money(data.balance)}</strong>
                    <button onClick={() => setTab("saldo")}>Recargar →</button>
                  </article>
                  <article className="rose">
                    <ShoppingBag />
                    <span>Total gastado</span>
                    <strong>
                      {money(
                        -data.entries
                          .filter((e) => e.kind === "purchase")
                          .reduce((n, e) => n + e.amount_cents, 0) / 100,
                      )}
                    </strong>
                    <small>En los últimos movimientos</small>
                  </article>
                  <article className="violet">
                    <Package />
                    <span>Compras</span>
                    <strong>{data.orders.length + data.webOrders.length + data.priorDeliveries.length + data.comboPurchases.length}</strong>
                    <button onClick={() => setTab("compras")}>Ver mis entregas →</button>
                  </article>
                </div>
                <BusinessCover appearance={normalizeAppearance(shop.appearance)} name={shop.name} />
                {!shop.id&&<><section className="seller-card space-y-3"><h3 className="font-bold text-lg">¿Qué necesitas hoy?</h3><div className="grid grid-cols-2 gap-3">{([["tienda","Comprar servicios",ShoppingBag],["reportes","Reportar una falla",LifeBuoy]] as const).map(([v,label,Icon])=><button key={v} onClick={()=>{setTab(v);if(v==="tienda"){setSku("");setQuery("");}if(v==="reportes"){setReportKind("reports");setReportOrder("");setReportTitle("");setReportMessage("");}}} className="flex flex-col items-center gap-2 rounded-xl border bg-card p-3 text-center text-sm font-semibold"><Icon className="size-6 text-primary"/>{label}</button>)}</div></section><StoreNotices/></>}
                <div className="flex justify-between items-center my-5">
                  <h3 className="font-bold">Disponible en la tienda</h3>
                  <button className="text-sm text-primary" onClick={() => {setSku("");setQuery("");setTab("tienda");}}>
                    Ver todo →
                  </button>
                </div>
                {!shop.id ? (
                  <Storefront embedded preview onSelect={(key,name)=>{setSku(key);setQuery(name);setKind("all");setTab("tienda");void loadProducts();}}/>
                ) : productsError ? (
                  <p role="alert">{productsError}</p>
                ) : products.length ? (
                  productGrid(products, 4)
                ) : (
                  <p className="seller-card text-muted-foreground">
                    Todavía no hay productos listos para compra con saldo.
                  </p>
                )}
              </>
            ) : null}
            {tab === "tienda" ? (!shop.id&&!sku?<Storefront embedded onPurchase={() => void load()} onSelect={(key,name)=>{setSku(key);setQuery(name);setKind("all");void loadProducts();}}/>:
              <>
                <p className="mb-4 text-sm text-muted-foreground">
                  {data.priceTier === "reseller" ? "Estás viendo las tarifas de revendedor. Solo aparecen productos con precio de revendedor configurado." : "Precios para cliente normal."} Disponibilidad y precio comprobados al comprar. Recibe tus accesos aquí mismo.
                </p>
                {!shop.id&&<Button variant="outline" className="mb-3" onClick={()=>{setSku("");setQuery("");}}><ArrowLeft className="size-4"/> Volver a todos los productos</Button>}
                <Input
                  aria-label="Buscar producto"
                  placeholder="Buscar plataforma o producto…"
                  value={query}
                  onChange={(e) => {setSku("");setQuery(e.target.value);}}
                />
                <div className="seller-tabs">
                  {[
                    ["all", "Todos"],
                    ["profile", "Perfiles"],
                    ["complete", "Completas"],
                  ].map(([v, l]) => (
                    <button
                      className={kind === v ? "active" : ""}
                      key={v}
                      onClick={() => setKind(v)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {productsError ? (
                  <p role="alert" className="seller-error">
                    {productsError}
                  </p>
                ) : null}
                {productGrid(
                  products.filter(
                    (p) =>
                      (kind === "all" || p.kind === kind) &&
                      (sku ? pricingKey(p.name,p.kind,p.months)===sku : `${p.name} ${p.type}`.toLowerCase().includes(query.toLowerCase())),
                  ),
                )}
                {!products.length ? (
                  <p className="seller-card text-muted-foreground">
                    El negocio debe cargar credenciales y precio en su stock para habilitar compras
                    con saldo.
                  </p>
                ) : null}
                {shop.id&&shop.features?.catalog&&<Button variant="outline" className="mt-5" asChild><a href={`/${encodeURIComponent(shop.slug)}`}>Catálogo y pedidos por WhatsApp</a></Button>}
              </>
            ) : null}
            {tab === "saldo" ? (
              <>
                <Suspense fallback={<p role="status">Cargando recargas…</p>}><CustomerRecharge id="" token="" shopSlug={slug} onBalanceChange={load} /></Suspense>
                {support && <div className="seller-card mt-4">
                  <h3 className="font-bold">Recargar con el negocio</h3>
                  <p className="text-sm text-muted-foreground my-3">
                    Solicita los datos de pago a soporte. El negocio verifica el pago y abona a tu
                    cuenta.
                  </p>
                  <Button asChild>
                    <a href={support} target="_blank" rel="noopener noreferrer">
                      Abrir WhatsApp
                    </a>
                  </Button>
                </div>}
              </>
            ) : null}
            {tab === "compras" ? (
              <div className="space-y-3">
                {data.priorDeliveries.map(service=>{const receipt=data.records.find(r=>r.id===service.orderId&&r.module==="requests"&&r.status==="completed");const active=service.status==="Entregada"&&data.reportableServices.some(r=>r.id===service.id);return <article key={"prior:"+service.id} className="seller-card space-y-2">
                  <div className="flex justify-between gap-2"><h3 className="font-bold">{service.title}</h3>{service.amount!==null&&<strong>{money(service.amount)}</strong>}</div>
                  <p className="text-sm text-muted-foreground">{service.status}</p>
                  <DeliveryDates deliveredOn={service.deliveredOn} expiresOn={service.expiresOn}/>
                  {active&&<div className="flex gap-2 flex-wrap">{receipt?.deliveryUrl&&<Button size="sm" asChild><a href={receipt.deliveryUrl} target="_blank" rel="noopener noreferrer">Abrir entrega</a></Button>}{receipt?.reply&&<Button size="sm" variant="outline" onClick={()=>void copyText(receipt.reply)}>Copiar entrega</Button>}<Button size="sm" variant="outline" onClick={()=>{setReportKind("reports");setReportOrder(service.id);setReportTitle(("Falla en "+service.title).slice(0,160));setTab("reportes");}}>Solicitar garantía</Button></div>}
                </article>;})}
                {data.replacements.map(r=><article key={"replacement:"+r.report_id} className="seller-card"><h3 className="font-bold">Reposición · {data.orders.find(o=>o.id===r.purchase_id)?.title||"Compra"}</h3><p className="text-sm">Cambio de cuenta sin cobro · {new Date(r.created_at).toLocaleDateString("es-MX")}</p></article>)}
                {data.comboPurchases.map(service => <article key={service.id} className="seller-card grid gap-2">
                  <h3 className="font-bold">{service.title}{service.gift ? " 🎁" : ""}</h3>
                  <p className="text-sm text-muted-foreground">{service.combo}{service.gift ? " · Obsequio" : ""}</p>
                  <DeliveryDates deliveredOn={service.deliveredOn} expiresOn={service.expiresOn} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy} onClick={() => void action(async () => {
                      setShowPassword(false);
                      setDelivery(await customerComboDelivery({ data: { slug, orderId: service.id } }));
                    })}>Ver acceso y guía</Button>
                    <Button size="sm" variant="outline" onClick={() => {
                      setReportKind("reports");
                      setReportOrder(service.id);
                      setReportTitle(("Falla en " + service.title).slice(0,160));
                      setTab("reportes");
                    }}>Reportar falla</Button>
                  </div>
                </article>)}
                {data.webOrders.map(order => (
                  <article key={order.id} className="seller-card space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <h3 className="font-bold break-words">{order.title}</h3>
                        <p className="text-sm text-muted-foreground">{({completed:"Entregado", in_process:"En proceso", cancelled:"Cancelado", rejected:"Rechazado"} as Record<string,string>)[order.status] || "Pagado · pendiente de entrega"}</p>
                      </div>
                      <strong className="shrink-0">{money(order.total)}</strong>
                    </div>
                    <DeliveryDates deliveredOn={order.deliveredOn} expiresOn={order.expiresOn}/>{order.status === "completed" && <div className="grid gap-2 sm:flex">
                      <Button size="sm" disabled={busy} onClick={() => void action(async () => {
                        setShowPassword(false);
                        setDelivery(await customerWebDelivery({ data: { slug, orderId: order.id } }));
                      })}>Ver acceso y guía</Button>
                      <Button size="sm" variant="outline" onClick={() => {
                        setReportKind("reports");
                        setReportOrder(order.id);
                        setReportTitle(`Falla en ${order.title}`.slice(0,160));
                        setTab("reportes");
                        window.scrollTo({top:0});
                      }}>Reportar falla</Button>
                    </div>}
                  </article>
                ))}{data.records.filter(r=>r.module==="requests"&&r.status==="completed"&&!r.isCombo&&!data.priorDeliveries.some(s=>s.orderId===r.id)).map(r=><article key={r.id} className="seller-card space-y-2"><h3 className="font-bold">{r.title}</h3><p className="text-sm text-muted-foreground">Entrega registrada</p>{r.deliveryUrl&&<Button asChild size="sm"><a href={r.deliveryUrl} target="_blank" rel="noopener noreferrer">Abrir documento</a></Button>}{r.reply&&<Button variant="outline" size="sm" onClick={()=>void copyText(r.reply)}>Copiar datos de entrega</Button>}</article>)}
                {data.records
                  .filter((r) => ["documents", "codes"].includes(r.module))
                  .map((r) => (
                    <article className="seller-card space-y-3" key={r.id}>
                      <h3 className="font-bold">{r.title}</h3>
                      {r.module === "codes" ? (
                        <>
                          <code className="text-xl tracking-widest">{r.value}</code>
                          <Button variant="outline" onClick={() => void copyText(r.value)}>
                            Copiar código
                          </Button>
                        </>
                      ) : (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              const doc = await customerDocument({
                                data: { slug, documentId: r.id },
                              });
                              const a = document.createElement("a");
                              a.href = doc.attachment;
                              a.download = doc.filename;
                              a.click();
                            })
                          }
                        >
                          Descargar documento
                        </Button>
                      )}
                    </article>
                  ))}
                {data.orders.length ? (
                  data.orders.map((o) => (
                    <article className="seller-card" key={o.id}>
                      <div className="flex justify-between gap-3">
                        <h3 className="font-bold">{o.title}</h3>
                        <strong>{money(o.amount_cents / 100)}</strong>
                      </div>
                      <p className="text-xs text-muted-foreground my-3">
                        {new Date(o.created_at).toLocaleString("es-MX")}
                        {o.expires_on ? ` · Vence ${o.expires_on}` : ""}
                      </p>
                      <div className="flex gap-2 flex-wrap">
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              setShowPassword(false);
                              setDelivery(
                                await customerDelivery({ data: { slug, orderId: o.id } }),
                              );
                            })
                          }
                        >
                          Ver entrega
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setReportKind("reports");
                            setReportOrder(o.id);
                            setReportTitle("Soporte · " + o.title);
                            setTab("reportes");
                          }}
                        >
                          Reportar una falla
                        </Button>
                      </div>
                    </article>
                  ))
                ) : data.webOrders.length || data.comboPurchases.length || data.priorDeliveries.length ? null : (
                  <p className="seller-card text-muted-foreground">
                    Tus compras y entregas aparecerán aquí.
                  </p>
                )}
              </div>
            ) : null}
            {tab === "reportes" || tab === "ayuda" ? (
              <>
                {tab==="ayuda"&&<div className="space-y-3 mb-4">{data.records.filter(r=>r.module==="faq").map(r=><article key={r.id} className="seller-card"><h3 className="font-bold">{r.title}</h3><p className="text-sm mt-2">{r.message}</p></article>)}</div>}
                <form
                  className="seller-card grid gap-2.5 max-sm:[&_input:not([type=checkbox])]:text-base max-sm:[&_select]:text-base max-sm:[&_textarea]:text-base"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (reportsClosed || (reporting && !validReport)) return;
                    void action(async () => {
                      await customerSubmit({
                        data: {
                          slug,
                          module: mainReport ? "reports" : reportKind,
                          title: reporting && reportOrder ? "Reporte de falla" : reportTitle,
                          message: reportMessage,
                          ...(reportOrder ? { orderId: reportOrder } : {}),
                          ...(reporting ? {
                            evidence: reportEvidence,
                            failure: { date: failureDate, incident: reportIncident, confirmations: reportConfirmations, version: REPORT_CONFIRMATION_VERSION },
                          } : {}),
                        },
                      });
                      setReportTitle("");
                      setReportMessage("");
                      setReportEvidence("");
                      setReportOrder("");
                      setFailureDate(businessToday());
                      setReportIncident("");
                      setReportConfirmations(emptyReportConfirmations);
                      await load();
                      toast.success(reporting ? "Reporte enviado. Puedes consultar la respuesta aquí." : "Solicitud enviada al negocio");
                    });
                  }}
                >
                  {reporting && <div className="rounded-lg bg-secondary p-2.5 text-secondary-foreground">
                    <h2 className="flex items-center gap-2 text-sm font-semibold"><LifeBuoy className="size-4 text-primary" aria-hidden="true" /> Reportar incidencia</h2>
                  </div>}
                  {!mainReport && <label className="seller-field">
                    <span>Tipo de solicitud</span>
                    <select
                      className="buyer-select"
                      value={reportKind}
                      onChange={(e) => {
                        const kind = e.target.value as typeof reportKind;
                        setReportKind(kind);
                        setTab(kind === "reports" ? "reportes" : "ayuda");
                      }}
                    >
                      {(!shop.features||shop.features.reports)&&<option value="reports">Reportar falla</option>}
                      {(!shop.features||shop.features.reports)&&<option value="questions">Pregunta / ayuda</option>}
                      {(!shop.features||shop.features.requests)&&<option value="requests">Pedido por encargo</option>}
                    </select>
                  </label>}
                  {reportsClosed && <p role="status" className="rounded-xl border bg-muted/40 p-3 text-sm">
                    {reportClosedMessage(reportWindow.next)}
                  </p>}
                  <label className="seller-field">
                    <span>{reporting ? "Selecciona tu servicio" : "Compra relacionada"}</span>
                    <select
                      className="buyer-select"
                      value={reportOrder}
                      required={mainReport || reportSettings?.allowManual === false}
                      onChange={(e) => setReportOrder(e.target.value)}
                    >
                      <option value="" disabled={mainReport}>{mainReport ? "Selecciona un servicio vigente" : reportSettings?.allowManual === false ? "Selecciona una compra" : "Sin compra relacionada"}</option>
                      {reportServices.map(order => (
                        <option key={order.id} value={order.id}>{order.title}{"expiresOn" in order ? ` · Vence ${reportDateLabel(order.expiresOn)}` : ""}</option>
                      ))}
                    </select>
                  </label>
                  {mainReport && !reportServices.length && <p role="status" className="text-sm">Tus servicios asignados y vigentes aparecerán aquí.</p>}
                  {reporting && (mainReport ? Boolean(reportService) : reportOrder || reportSettings?.allowManual !== false) && <ReportVisualGuide
                    key={slug}
                    slug={slug}
                    appearance={shop.appearance}
                    service={serviceTitle}
                    ma2={mainReport}
                  />}
                  {reporting ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {!mainReport && !reportOrder && reportSettings?.allowManual !== false && <label className="seller-field sm:col-span-2">
                        <span>Nombre del servicio</span>
                        <Input required minLength={2} maxLength={160} value={reportTitle} onChange={event => setReportTitle(event.target.value)} />
                      </label>}
                      <label className="seller-field rounded-lg border p-2">
                        <span className="flex items-center gap-1.5"><CalendarDays className="size-4 text-primary" aria-hidden="true" /> Fecha de falla</span>
                        <Input className="min-w-0 max-w-full" type="date" required max={businessToday()}
                          value={failureDate} onChange={event => setFailureDate(event.target.value)} />
                      </label>
                      <label className="seller-field rounded-lg border p-2">
                        <span>Incidencia</span>
                        <select className="buyer-select" required value={reportIncident}
                          onChange={event => setReportIncident(event.target.value as ReportIncident | "")}>
                          <option value="">Selecciona una incidencia</option>
                          {incidentOptions.map(value => <option key={value} value={value}>{reportIncidentDetails(value)[0]}</option>)}
                        </select>
                      </label>
                      {reportIncident && <div className="rounded-lg bg-secondary p-2.5 text-sm text-secondary-foreground sm:col-span-2">
                        <p className="flex items-center gap-1.5 font-semibold"><Info className="size-4 text-primary" aria-hidden="true" /> ¿Qué significa?</p>
                        <p className="mt-1">{reportIncidentDetails(reportIncident)[1]}</p>
                      </div>}
                    </div>
                  ) : (
                    <>
                      <label className="seller-field">
                        <span>Asunto</span>
                        <Input required minLength={2} maxLength={160} value={reportTitle} onChange={e => setReportTitle(e.target.value)} />
                      </label>
                      <label className="seller-field">
                        <span>Describe lo que necesitas</span>
                        <Textarea required minLength={2} maxLength={2000} value={reportMessage} onChange={e => setReportMessage(e.target.value)} />
                      </label>
                    </>
                  )}
                  {reporting && <div className="space-y-2 rounded-lg border border-dashed p-2.5">
                    <label className="seller-field">
                      <span className="flex items-center gap-1.5"><ImagePlus className="size-4 text-primary" aria-hidden="true" /> Captura de la falla (obligatoria)</span>
                      <Input type="file" accept="image/*" disabled={busy || evidenceLoading} onChange={async event => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        if (!file) return;
                        const upload = ++reportUpload.current;
                        setReportEvidence("");
                        setEvidenceLoading(true);
                        try {
                          const evidence = (await prepareGalleryImage(file)).image;
                          if (reportUpload.current === upload) setReportEvidence(evidence);
                        } catch (error) {
                          if (reportUpload.current === upload) toast.error(error instanceof Error ? error.message : "No se pudo agregar la captura");
                        } finally {
                          if (reportUpload.current === upload) setEvidenceLoading(false);
                        }
                      }} />
                    </label>
                    {reportEvidence && <div className="flex items-center justify-between gap-2 text-xs">
                      <span role="status">Captura adjunta</span>
                      <Button type="button" variant="ghost" size="sm" onClick={()=>setReportEvidence("")}>Quitar captura</Button>
                    </div>}
                  </div>}
                  {reporting && <>
                    <label className="seller-field">
                      <span>Observaciones {reportIncident === "other" ? "" : "(opcional)"}</span>
                      <Textarea required={reportIncident === "other"} maxLength={observationsLimit} rows={2} value={reportMessage}
                        onChange={event => setReportMessage(event.target.value)} />
                      <small className="text-right text-muted-foreground">{reportMessage.length} / {observationsLimit}</small>
                    </label>
                    <fieldset className="space-y-2 rounded-xl border p-3">
                      <legend className="px-1 text-sm font-semibold">Confirmaciones</legend>
                      {Object.entries(REPORT_CONFIRMATIONS).map(([name, label]) => {
                        const key = name as keyof typeof reportConfirmations;
                        return (
                          <label key={key} className="flex items-start gap-2 text-sm">
                            <input type="checkbox" required className="mt-1 size-4 shrink-0 accent-primary" checked={reportConfirmations[key]}
                              onChange={event => setReportConfirmations(current => ({ ...current, [key]: event.target.checked }))} />
                            <span>{label}</span>
                          </label>
                        );
                      })}
                    </fieldset>
                  </>}
                  <Button className={reporting ? "w-full" : undefined} disabled={busy || evidenceLoading || reportsClosed || (reporting && !validReport)}>
                    {reporting && <Send className="size-4" aria-hidden="true" />}{reporting ? "Enviar reporte" : "Enviar solicitud"}
                  </Button>
                  {reporting && !validReport && !reportsClosed && <p className="text-center text-xs text-muted-foreground">Completa la incidencia, la captura y las confirmaciones para enviar el reporte.</p>}
                </form>
                <div className="mt-4 space-y-2">
                  {tab === "reportes" && <h2 className="text-sm font-semibold">Mis reportes</h2>}
                  {data.records
                    .filter((r) => tab === "reportes" ? r.module === "reports" : ["questions", "requests"].includes(r.module))
                    .map((r) => r.module === "reports" ? (
                      <details className="seller-disclosure" key={r.id}>
                        <summary>
                          <span className="min-w-0 flex-1">
                            <strong className="block break-words text-sm">{r.purchaseTitle || r.title}</strong>
                            <span className="block text-xs text-muted-foreground">#{r.id.slice(-8)} · {reportDateLabel(r.createdAt) || "Sin fecha"}</span>
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === "resolved"
                            ? "bg-muted text-foreground" : r.status === "in_progress" ? "bg-secondary text-secondary-foreground"
                              : "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100"}`}>{STATUS[r.status] || r.status}</span>
                        </summary>
                        <div className="seller-disclosure-body space-y-2 text-sm">
                          {r.message && <p className="whitespace-pre-wrap break-words">{r.message}</p>}
                          {r.reply && <div className="rounded-lg bg-secondary p-2.5 text-secondary-foreground">
                            <p className="font-semibold">Respuesta del negocio</p>
                            <p className="whitespace-pre-wrap break-words">{r.reply}</p>
                          </div>}
                          {r.deliveryUrl && /^https?:\/\//i.test(r.deliveryUrl) && <Button asChild size="sm" variant="outline">
                            <a href={r.deliveryUrl} target="_blank" rel="noopener noreferrer">Ver entrega del pedido</a>
                          </Button>}
                        </div>
                      </details>
                    ) : (
                      <article className="seller-card" key={r.id}>
                        <h3 className="font-bold">{r.title}</h3>
                        <span className="text-xs text-primary">{STATUS[r.status] || r.status}</span>
                        {r.purchaseTitle && <p className="mt-2 text-xs text-muted-foreground">Compra: {r.purchaseTitle}</p>}
                        <p className="text-sm whitespace-pre-wrap mt-2">{r.message}</p>
                        {r.reply ? (
                          <p className="rounded-xl bg-primary/5 p-3 mt-3 text-sm whitespace-pre-wrap">
                            <b>Respuesta del negocio:</b> {r.reply}
                          </p>
                        ) : null}
                        {r.deliveryUrl && /^https?:\/\//i.test(r.deliveryUrl) ? (
                          <Button asChild variant="outline" className="mt-3">
                            <a href={r.deliveryUrl} target="_blank" rel="noopener noreferrer">
                              Ver entrega del pedido
                            </a>
                          </Button>
                        ) : null}
                      </article>
                    ))}
                </div>
              </>
            ) : null}
            {tab === "avisos" ? (
              <div className="space-y-3">
                {data.records
                  .filter((r) => r.module==="notices")
                  .map((r) => (
                    <article className="seller-card" key={r.id}>
                      <h3 className="font-bold">{r.title}</h3>
                      <p className="text-sm whitespace-pre-wrap mt-3">{r.message}</p>
                    </article>
                  ))}
                {!data.records.some((r) => r.module==="notices") ? (
                  <p className="seller-card text-muted-foreground">No hay avisos nuevos.</p>
                ) : null}
              </div>
            ) : null}
            {tab === "movimientos" ? (
              <>
                <div className="seller-tabs">
                  {[
                    ["all", "Todos"],
                    ["purchase", "Compras"],
                    ["recharge", "Recargas"],
                    ["withdrawal", "Retiros"],
                  ].map(([v, l]) => (
                    <button
                      className={ledger === v ? "active" : ""}
                      key={v}
                      onClick={() => setLedger(v)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <div className="space-y-2">
                  {data.entries
                    .filter((e) => ledger === "all" || e.kind === ledger)
                    .map((e) => (
                      <article className="seller-card flex justify-between gap-3" key={e.id}>
                        <div>
                          <p className="text-sm font-semibold">{e.note}</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {new Date(e.created_at).toLocaleString("es-MX")}
                          </p>
                        </div>
                        <strong
                          className={e.amount_cents > 0 ? "text-emerald-700" : "text-rose-600"}
                        >
                          {e.amount_cents > 0 ? "+" : ""}
                          {money(e.amount_cents / 100)}
                        </strong>
                      </article>
                    ))}
                  {!data.entries.length ? (
                    <p className="seller-card text-muted-foreground">Todavía no hay movimientos.</p>
                  ) : null}
                </div>
              </>
            ) : null}
            {tab === "cuenta" ? (
              <div className="space-y-4">
                <section className="seller-card">
                  <h3 className="font-bold">Tus datos</h3>
                  <p className="text-sm mt-3">{data.name}</p>
                  <p className="text-sm text-muted-foreground">{data.email}</p>
                  {data.clientReference&&<p className="mt-2 text-sm font-semibold">Referencia permanente: {data.clientReference}</p>}
                </section>
                <form
                  className="seller-card space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action(async () => {
                      if (password !== confirmation)
                        throw new Error("Las contraseñas no coinciden");
                      await customerChangePassword({ data: { slug, currentPassword, password } });
                      setCurrentPassword("");
                      setPassword("");
                      setConfirmation("");
                      await load();
                      toast.success("Contraseña actualizada");
                    });
                  }}
                >
                  <h3 className="font-bold">
                    {data.mustChange
                      ? "Cambia tu contraseña temporal para continuar"
                      : "Cambiar mi contraseña"}
                  </h3>
                  <label className="seller-field">
                    <span>Contraseña actual</span>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      maxLength={128}
                    />
                  </label>
                  <label className="seller-field">
                    <span>Nueva contraseña · 10 caracteres, letras y números</span>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      minLength={10}
                      maxLength={128}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <label className="seller-field">
                    <span>Confirmar nueva contraseña</span>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      required
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                    />
                  </label>
                  <Button disabled={busy}>Guardar contraseña</Button>
                </form>
              </div>
            ) : null}
          </section>
        </div>
      )}
      <Dialog open={recoveryOpen} onOpenChange={(open) => {
        if (!recoveryBusy) setRecoveryOpen(open);
      }}>
        <DialogContent hideClose={recoveryBusy} className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card">
          <DialogHeader className="pr-6">
            <DialogTitle>Recuperar contraseña</DialogTitle>
            <DialogDescription>
              {recoverySent
                ? "Si el correo está registrado, recibirás un enlace para crear una contraseña nueva. Si no lo ves en tu bandeja de entrada, revisa la carpeta de Spam o correo no deseado."
                : [recoveryNotice, "Escribe de nuevo el correo con el que registraste tu cuenta."].filter(Boolean).join(" ")}
            </DialogDescription>
          </DialogHeader>
          {recoverySent ? (
            <Button type="button" onClick={() => setRecoveryOpen(false)}>Volver a iniciar sesión</Button>
          ) : (
            <form className="space-y-4" onSubmit={async (event) => {
              event.preventDefault();
              if (recoveryBusy) return;
              if (isManagedAccessEmail(recoveryEmail)) {
                setRecoveryError("Este acceso lo administra MA². Contacta a soporte para recuperar tu acceso sin crear otra cuenta.");
                return;
              }
              setRecoveryBusy(true);
              setRecoveryError("");
              try {
                await customerRequestRecovery({data: {email: recoveryEmail.trim()}});
                setRecoverySent(true);
              } catch {
                setRecoveryError("No se pudo solicitar el enlace. Intenta más tarde.");
              } finally {
                setRecoveryBusy(false);
              }
            }}>
              <label className="seller-field">
                <span>Correo electrónico</span>
                <Input type="email" autoComplete="email" required maxLength={254} disabled={recoveryBusy}
                  value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} />
              </label>
              {recoveryError && <p role="alert" className="text-sm text-destructive">{recoveryError}</p>}
              <Button type="submit" disabled={recoveryBusy} className="w-full">
                {recoveryBusy ? "Solicitando enlace…" : "Enviar enlace"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(delivery)}
        onOpenChange={(v) => {
          if (!v) {
            setDelivery(null);
            setShowPassword(false);
          }
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100%_-_1rem)] max-w-lg gap-2.5 overflow-x-hidden overflow-y-auto rounded-2xl bg-card p-3 max-sm:[&_input]:text-base sm:p-5">
          <DialogHeader className="rounded-lg bg-secondary p-2.5 pr-10 text-left text-secondary-foreground">
            <DialogTitle className="flex items-center gap-2"><FileText className="size-4 shrink-0" aria-hidden="true" /> Ficha de tu servicio</DialogTitle>
            <DialogDescription>Datos de acceso y vigencia de tu entrega</DialogDescription>
          </DialogHeader>
          {delivery ? (
            <div className="grid min-w-0 gap-2.5">
              <section className="grid gap-2 rounded-xl border p-2.5" aria-label="Datos del servicio">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <StockPlatformMark name={delivery.title} />
                  <h3 className="min-w-0 flex-1 break-words font-semibold">{delivery.title}</h3>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                    {delivery.expiresOn ? "Activo" : "Entregado"}
                  </span>
                </div>
                {delivery.username && (<label className="seller-field">
                  <span className="flex items-center gap-1.5"><Mail className="size-3.5 text-primary" aria-hidden="true" /> Usuario / correo</span>
                  <div className="flex gap-2">
                    <Input className="min-w-0" readOnly value={delivery.username} />
                    <Button
                      aria-label="Copiar usuario"
                      size="icon"
                      variant="outline"
                      onClick={() => void copyText(delivery.username)}
                    >
                      <Copy className="size-4" />
                    </Button>
                  </div>
                </label>)}
                {delivery.password && (<label className="seller-field">
                  <span className="flex items-center gap-1.5"><KeyRound className="size-3.5 text-primary" aria-hidden="true" /> Contraseña de la plataforma</span>
                  <div className="flex gap-2">
                    <Input
                      className="min-w-0"
                      readOnly
                      type={showPassword ? "text" : "password"}
                      value={delivery.password}
                    />
                    <Button
                      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      size="icon"
                      variant="outline"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                    <Button
                      aria-label="Copiar contraseña"
                      size="icon"
                      variant="outline"
                      onClick={() => void copyText(delivery.password)}
                    >
                      <Copy className="size-4" />
                    </Button>
                  </div>
                </label>)}
                {delivery.profilePin ? (
                  <p className="text-sm">
                    Perfil / PIN: <b>{delivery.profilePin}</b>
                  </p>
                ) : null}
                {delivery.link && <Button asChild size="sm" variant="outline" className="justify-start">
                  <a href={delivery.link} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden="true" /> Abrir enlace de acceso</a>
                </Button>}
              </section>
              <DeliveryDates deliveredOn={delivery.deliveredOn} expiresOn={delivery.expiresOn} />
              {(delivery.notes || delivery.guides.length > 0 || delivery.username) && (
                <details className="seller-disclosure">
                  <summary className="bg-secondary text-sm font-semibold text-secondary-foreground"><PlayCircle className="size-4 text-primary" aria-hidden="true" /> Instrucciones de acceso</summary>
                  <div className="seller-disclosure-body space-y-3">
                    {delivery.notes && <p className="whitespace-pre-wrap break-words text-sm">{delivery.notes}</p>}
                    {delivery.guides.map((guide, index) => (
                      <figure className="space-y-2" key={index}>
                        <figcaption className="text-sm font-semibold">{guide.title}</figcaption>
                        <img src={guide.image} alt={guide.title} className="w-full rounded-xl border" loading="lazy" />
                      </figure>
                    ))}
                    {delivery.username && <p className="text-sm text-muted-foreground">
                      Ingresa con estos datos en la aplicación o sitio oficial de la plataforma. Respeta los dispositivos y el tipo de cuenta que compraste.
                    </p>}
                  </div>
                </details>
              )}
              <details className="seller-disclosure">
                <summary className="bg-secondary text-sm font-semibold text-secondary-foreground"><ShieldCheck className="size-4 text-primary" aria-hidden="true" /> Condiciones de uso y garantía</summary>
                <ul className="seller-disclosure-body list-inside list-disc space-y-1 text-sm">
                  <li>Usa el servicio según la modalidad que contrataste.</li>
                  <li>Conserva los datos y ajustes de la cuenta en la que recibiste el servicio.</li>
                  <li>Para solicitar garantía ante una falla, repórtala desde este servicio.</li>
                </ul>
              </details>
              <div className="grid grid-cols-2 gap-1.5 [&>button]:min-h-9 [&>button]:px-1.5">
                <Button size="sm" onClick={async () => {
                  try {
                    await copyText([
                      delivery.title,
                      delivery.username && "Usuario: " + delivery.username,
                      delivery.password && "Contraseña: " + delivery.password,
                      delivery.profilePin && "Perfil / PIN: " + delivery.profilePin,
                      delivery.link && "Enlace: " + delivery.link,
                      delivery.deliveredOn && "Entrega: " + deliveryDateLabel(delivery.deliveredOn),
                      delivery.expiresOn && "Vencimiento: " + deliveryDateLabel(delivery.expiresOn),
                    ].filter(Boolean).join("\n"));
                    toast.success("Ficha copiada");
                  } catch { toast.error("No se pudo copiar la ficha."); }
                }}><Copy className="size-4" aria-hidden="true" /> Copiar ficha</Button>
                <Button size="sm" variant="outline" onClick={() => {
                  setReportKind("reports");
                  setReportOrder(delivery.id);
                  setReportTitle(`Falla en ${delivery.title}`.slice(0,160));
                  setDelivery(null);
                  setTab("reportes");
                  window.scrollTo({top:0});
                }}><Flag className="size-4" aria-hidden="true" /> Reportar falla</Button>
              </div>
              {support && <Button asChild size="sm" variant="outline">
                <a href={support} target="_blank" rel="noopener noreferrer">Soporte por WhatsApp</a>
              </Button>}
            </div>
          ) : null}
          {delivery && <PlatformSignInGuide ma2={!shop.id} service={delivery.title} hasPassword={Boolean(delivery.password)} onAsk={() => {
            setReportKind("questions");
            setReportOrder(delivery.id);
            setReportTitle(`Ayuda de acceso · ${delivery.title}`.slice(0, 160));
            setReportMessage("");
            setDelivery(null);
            setShowPassword(false);
            setTab("ayuda");
            window.scrollTo({ top: 0 });
          }} />}
        </DialogContent>
      </Dialog>
    </main>
    </MainStockPlatformImages>
  );
}
