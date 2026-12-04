import { isCommercialPilot } from "@/lib/menus/pilot";
import type { ReactNode } from "react";
import { businessToday, expiresAfterMonths } from "@/lib/stock/duration";
import { customerBusinessPath, ownerBusinessPath, publicBusinessPath } from "@/lib/menus/links";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToolFrame } from '@/components/workspace/tool-frame';
import { BusinessAppearanceEditor } from './appearance-editor';
import { ImageLibraryPicker } from "@/components/catalog/image-library-picker";
import { copyText } from "@/lib/browser/clipboard";
/** Apartado "Menús" — solo visible dentro del modo administrador. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronLeft, Copy, DatabaseBackup, Eye, EyeOff, History, ImagePlus, KeyRound, LayoutGrid, Link2, Loader2, MoreHorizontal, Palette, Plus, ShieldCheck, Store, Trash2, UtensilsCrossed, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { friendlyServerError } from "@/lib/server-error";
import { saveLibraryImage } from "@/lib/image-library";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getSavedCode, saveCode } from "@/lib/notify/client";
import { BusinessTools } from "@/components/catalog/business-tools";
import {
  menusCounts,
  menusDeleteBusiness,
  menusDeleteCategory,
  menusDeleteItem,
  menusExport,
  menusList,
  menusLoad,
  menusRenewContract,
  menusSaveBusiness,
  menusSaveCategory,
  menusSaveItem,
  menusSetAccess,
  menusSetCredentials,
  menusGenerateAccess,
  menusSetFeatures,
} from "@/lib/menus/menus.functions";
import {
  businessStatus,
  COMMERCIAL_FEATURES,
  EDIT_FEATURES,
  FEATURE_LABELS,
  VIEW_FEATURES,
  SHOP_ADMIN_PERMISSION_GROUPS,
  type FeatureKey,
  type MenuBusiness,
  type MenuCategory,
  type MenuItem,
  type MenuSpace,
} from "@/lib/menus/types";

const serviceLabels = {
  store:"Tienda completa", catalog:"Catálogo digital", menu:"Menú digital", directory:"Directorio digital",
} as const;
type NewService = keyof typeof serviceLabels;
type ShopSection = "owner" | "issue" | "permissions" | "contract" | "renew";

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);

const errText = (e: unknown) => friendlyServerError(e, "Ocurrió un error");

function ContractCard({ id, title, icon: Icon, children, onToggle }: {
  id?: string;
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  onToggle?: (open: boolean) => void;
}) {
  return (
    <details id={id} className="seller-disclosure scroll-mt-3"
      onToggle={event => onToggle?.(event.currentTarget.open)}>
      <summary className="min-h-11 text-sm font-semibold">
        <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />{title}
      </summary>
      <div className="seller-disclosure-body space-y-3">{children}</div>
    </details>
  );
}

function RemoveOption({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={`Opciones de ${label}`}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="text-destructive" onSelect={onRemove}>
          <Trash2 className="size-4" /> Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}


export function MenusDialog({embedded=false}:{embedded?:boolean}={}) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const [open, setOpen] = useState(embedded);
  const [code, setCode] = useState(() => getSavedCode());
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingFeatures, setSavingFeatures] = useState(false);
  const featureSavePending = useRef(false);
  const [loadError, setLoadError] = useState("");
  const [businesses, setBusinesses] = useState<MenuBusiness[]>([]);
  const [counts, setCounts] = useState<Record<string, { cats: number; items: number }>>({});
  const [shopSection, setShopSection] = useState<ShopSection | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [spaces, setSpaces] = useState<MenuSpace[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState("");
  const [accessUsername, setAccessUsername] = useState("");
  const [accessPassword, setAccessPassword] = useState("");
  const [accessPassword2, setAccessPassword2] = useState("");
  const [showAccessPassword, setShowAccessPassword] = useState(false);
  const [creation,setCreation]=useState<NewService|null>(null);
  const [ownerSetup,setOwnerSetup]=useState<Awaited<ReturnType<typeof menusGenerateAccess>>|null>(null);
  const [contractStart, setContractStart] = useState(businessToday);
  const [contractMonths, setContractMonths] = useState("");
  const [backupOpen, setBackupOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const calculatedExpiry = contractMonths && /^\d{4}-\d{2}-\d{2}$/.test(contractStart)
    ? expiresAfterMonths(contractStart, Number(contractMonths))
    : "";

  const refreshList = useCallback(async (value: string) => {
    const [list, c] = await Promise.all([
      menusList({ data: { code: value } }),
      menusCounts({ data: { code: value } }),
    ]);
    setBusinesses(list);
    setCounts(c);
  }, []);

  const openMenu = useCallback(
    async (businessId: string, section: ShopSection | null = null) => {
      setOwnerSetup(null);
      setBusy(true);
      try {
        const data = await menusLoad({ data: { code, businessId } });
        setCategories(data.categories);
        setItems(data.items);
        setSpaces(data.spaces);
        setSelectedSpaceId(data.spaces.find((space) => space.kind === "directory")?.id ?? data.spaces[0]?.id ?? "");
        setSelected(businessId);
        setShopSection(section);
      } catch (e) {
        toast.error(errText(e));
      } finally {
        setBusy(false);
      }
    },
    [code],
  );

  const login = useCallback(async () => {
    setBusy(true);
    setLoadError("");
    try {
      await refreshList(code.trim());
      saveCode(code.trim());
      setUnlocked(true);
    } catch (e) {
      const message = errText(e);
      setLoadError(/Login Redirect|edge-access|Please enable JavaScript/i.test(message) ? "Netlify bloqueó la llamada del servidor. Tus clientes no se borraron." : message);
    } finally {
      setBusy(false);
    }
  }, [code, refreshList]);

  useEffect(() => {
    if (!open) {
      setUnlocked(false);
      setSelected(null);
      return;
    }
    // Reutiliza el PIN guardado del administrador y vuelve a validarlo en el servidor.
    void login();
  }, [open, login]);

  /* --------------------------------- Negocios -------------------------------- */

  const addBusiness = async (form:FormData) => {
    if (!creation || busy) return;
    const text=(name:string)=>String(form.get(name)||"").trim();
    setBusy(true);
    try {
      const created = await menusSaveBusiness({data:{code,business:{
        serviceKind:creation,slug:text("slug"),name:text("name"),ownerName:text("ownerName"),
        ownerEmail:text("ownerEmail"),whatsapp:text("whatsapp"),notes:text("notes"),active:creation!=="store",
        contractStartedOn:text("contractStartedOn")||undefined,expiresOn:text("expiresOn")||null,
        renewalPrice:Number(text("renewalPrice"))||0,planName:serviceLabels[creation],sortIndex:businesses.length,
      }}});
      setCreation(null);
      await refreshList(code);
      await openMenu(created.id, "permissions");
      toast.success(`${serviceLabels[creation]} creado`);
    }catch(e){toast.error(errText(e));}
    finally{setBusy(false);}
  };

  const issueOwnerAccess=async(business:MenuBusiness)=>{
    const username=accessUsername.trim().toLowerCase() || business.slug;
    if(business.hasAccess&&!confirm("¿Generar un acceso nuevo para la persona propietaria? Su acceso anterior dejará de funcionar."))return;
    setBusy(true);
    try{
      const issued=await menusGenerateAccess({data:{code,id:business.id,username}});
      setOwnerSetup(issued);
      await refreshList(code);
    }catch(e){toast.error(errText(e));}
    finally{setBusy(false);}
  };

  const patchBusiness = async (business: MenuBusiness) => {
    try {
      const saved = await menusSaveBusiness({ data: { code, business } });
      setBusinesses((prev) => prev.map((b) => (b.id === saved.id ? saved : b)));
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const setPermissions = async (business: MenuBusiness, keys: readonly FeatureKey[], value: boolean) => {
    if (featureSavePending.current) return;
    featureSavePending.current = true;
    setSavingFeatures(true);
    try {
      const features = { ...business.features };
      for (const key of keys) features[key] = value;
      const saved = await menusSetFeatures({ data: { code, id: business.id, features } });
      setBusinesses((prev) => prev.map((b) => b.id === saved.id ? { ...b, features: saved.features } : b));
    } catch (e) {
      toast.error(errText(e));
    } finally {
      featureSavePending.current = false;
      setSavingFeatures(false);
    }
  };

  const saveCredentials = async (business: MenuBusiness) => {
    const username = accessUsername.trim().toLowerCase();
    if (username.length < 3) return toast.error("Escribe un usuario de al menos 3 caracteres");
    if (accessPassword.length < 6) return toast.error("La contraseña debe tener al menos 6 caracteres");
    if (accessPassword !== accessPassword2) return toast.error("Las contraseñas no coinciden");
    try {
      await menusSetCredentials({ data: { code, id: business.id, username, password: accessPassword } });
      setAccessPassword("");
      setAccessPassword2("");
      await refreshList(code);
      toast.success("Usuario y contraseña guardados");
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const patchAccess = async (
    business: MenuBusiness,
    change: { suspended?: boolean; revoke?: boolean },
  ) => {
    try {
      const saved = await menusSetAccess({ data: { code, id: business.id, ...change } });
      setBusinesses((prev) => prev.map((b) => (b.id === saved.id ? saved : b)));
    } catch (e) {
      toast.error(errText(e));
    }
  };


  const removeBusiness = async (id: string) => {
    if (!window.confirm("¿Eliminar este negocio y su contenido?")) return;
    try {
      await menusDeleteBusiness({ data: { code, id } });
      setBusinesses((prev) => prev.filter((b) => b.id !== id));
      if (selected === id) setSelected(null);
      toast.success("Negocio eliminado");
    } catch (e) {
      toast.error(errText(e));
    }
  };

  /* -------------------------------- Categorías ------------------------------- */

  const addCategory = async (parentId: string | null = null) => {
    if (!selected) return;
    try {
      const saved = await menusSaveCategory({
        data: {
          code,
          category: { businessId: selected, spaceId: selectedSpaceId || null, parentId, name: parentId ? "Subsección" : "Categoría", sortIndex: categories.length },
        },
      });
      setCategories((prev) => [...prev, saved]);
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const patchCategory = async (category: MenuCategory) => {
    try {
      const saved = await menusSaveCategory({ data: { code, category } });
      setCategories((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const removeCategory = async (id: string) => {
    if (!window.confirm("¿Eliminar esta categoría? Su contenido quedará sin categoría.")) return;
    try {
      await menusDeleteCategory({ data: { code, id } });
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setItems((prev) => prev.map((i) => (i.categoryId === id ? { ...i, categoryId: null } : i)));
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const copyExistingCardsToSubsection = async (categoryId: string) => {
    if (!selected || !selectedSpaceId) return;
    const source = items.filter((item) => item.spaceId === selectedSpaceId).slice(0, 3);
    if (!source.length) return toast.error("No hay tarjetas para copiar");
    const existingNames = new Set(items.filter((item) => item.categoryId === categoryId).map((item) => item.name.toLowerCase()));
    try {
      const created: MenuItem[] = [];
      for (const item of source) {
        if (existingNames.has(item.name.toLowerCase())) continue;
        created.push(await menusSaveItem({ data: { code, item: { ...item, id: undefined, businessId: selected, spaceId: selectedSpaceId, categoryId, sortIndex: items.length + created.length } } }));
      }
      setItems((prev) => [...prev, ...created]);
      toast.success(created.length ? `${created.length} tarjetas agregadas a la subsección` : "Las tarjetas ya estaban en esta subsección");
    } catch (e) {
      toast.error(errText(e));
    }
  };

  /* --------------------------------- Platillos -------------------------------- */

  const addItem = async () => {
    if (!selected) return;
    try {
      const saved = await menusSaveItem({
        data: {
          code,
          item: {
            businessId: selected,
            spaceId: selectedSpaceId || null,
            categoryId: categories.find((category) => category.spaceId === selectedSpaceId && !category.parentId)?.id ?? null,
            name: "Platillo nuevo",
            description: "",
            price: 0,
            priceText: "",
            imageUrl: "",
            whatsapp: "",
            whatsappMessage: "",
            available: true,
            sortIndex: items.length,
          },
        },
      });
      setItems((prev) => [...prev, saved]);
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const patchItem = async (item: MenuItem) => {
    try {
      const saved = await menusSaveItem({ data: { code, item } });
      setItems((prev) => prev.map((i) => (i.id === saved.id ? saved : i)));
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const removeItem = async (id: string) => {
    if (!window.confirm("¿Eliminar este registro de contenido?")) return;
    try {
      await menusDeleteItem({ data: { code, id } });
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const business = businesses.find((b) => b.id === selected) ?? null;
  const kind = spaces.find(space => space.id === selectedSpaceId)?.kind || business?.serviceKind;
  const contentLabel = kind === "menu" ? "Platillos" : kind === "directory" ? "Publicaciones" : "Productos";
  const permissionSections = [
    { title: "Visibilidad pública", keys: VIEW_FEATURES },
    { title: "Edición del contenido", keys: EDIT_FEATURES.filter(key =>
      !COMMERCIAL_FEATURES.some(item => item === key) &&
      (business?.serviceKind === "store" || business?.serviceKind == null ||
        !key.endsWith("_module") || key === `${business.serviceKind}_module`)) },
  ];
  const permissionSwitch = (key: FeatureKey) => business && (
    <label key={key} className="flex items-center gap-2 text-sm">
      <Switch checked={business.features[key]} disabled={savingFeatures}
        onCheckedChange={value => void setPermissions(business, [key], value)}
        aria-label={FEATURE_LABELS[key]} />
      <span className="min-w-0 flex-1">{FEATURE_LABELS[key]}</span>
    </label>
  );
  const permissionCount = (keys: readonly FeatureKey[]) => business
    ? keys.filter(key => business.features[key]).length : 0;
  const groupPermissionActions = (keys: readonly FeatureKey[]) => business && (
    <div className="col-span-full flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={savingFeatures || permissionCount(keys) === keys.length}
        onClick={() => void setPermissions(business, keys, true)}>Activar todos</Button>
      <Button type="button" size="sm" variant="outline" disabled={savingFeatures || permissionCount(keys) === 0}
        onClick={() => void setPermissions(business, keys, false)}>Desactivar todos</Button>
    </div>
  );
  const updateBusiness = (saved: MenuBusiness) =>
    setBusinesses(prev => prev.map(item => item.id === saved.id ? saved : item));
  const spaceCategories = categories.filter((category) => category.spaceId === selectedSpaceId);
  const spaceItems = items.filter((item) => item.spaceId === selectedSpaceId);
  const mainCategories = spaceCategories.filter((category) => !category.parentId);

  useEffect(() => {
    setTeamOpen(false);
    setBackupOpen(false);
    setHistoryOpen(false);
  }, [business?.id]);

  useEffect(() => {
    setAccessUsername(business?.accessUsername ?? "");
    setAccessPassword("");
    setAccessPassword2("");
  }, [business?.id, business?.accessUsername]);

  useEffect(() => {
    if (!selected || !shopSection) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(`shop-${shopSection}`);
      const disclosure = target?.closest("details");
      if (disclosure) disclosure.open = true;
      (target instanceof HTMLDetailsElement ? target.querySelector("summary") : target)?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
      setShopSection(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, shopSection]);

  const renewContract = async (event: React.FormEvent<HTMLFormElement>, shop: MenuBusiness) => {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const saved = await menusRenewContract({ data: {
        code, id: shop.id, amount: Number(values.get("amount")), note: String(values.get("note") || ""),
      } });
      setBusinesses((prev) => prev.map((entry) => entry.id === saved.id ? saved : entry));
      toast.success("Vigencia renovada");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const shopActions = (shop: MenuBusiness) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={`Configurar ${shop.name}`}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><a href={publicBusinessPath(shop)} target="_blank" rel="noreferrer">Abrir tienda</a></DropdownMenuItem>
        <DropdownMenuItem asChild><a href={ownerBusinessPath(shop)} target="_blank" rel="noreferrer">Acceso de propietario</a></DropdownMenuItem>
        <DropdownMenuItem asChild><a href={customerBusinessPath(shop)} target="_blank" rel="noreferrer">Acceso de clientes</a></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={busy} onSelect={() => void openMenu(shop.id, "permissions")}>Configurar permisos</DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => void openMenu(shop.id, "contract")}>Administrar contratación</DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => void openMenu(shop.id, "issue")}>
          {shop.hasAccess ? "Recuperar acceso" : "Generar acceso"}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => void openMenu(shop.id, "renew")}>Renovar vigencia</DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => {
          if (!shop.active) void openMenu(shop.id, "contract");
          else void patchAccess(shop, { suspended: !shop.accessSuspended });
        }}>
          {shop.active && !shop.accessSuspended ? "Suspender" : "Activar"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive" disabled={busy} onSelect={() => void removeBusiness(shop.id)}>
          <Trash2 className="size-4" /> Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const masterBackup = async () => {
    if (!businesses.length) return toast.error("Todavía no hay clientes para respaldar");
    setBusy(true);
    try {
      const catalogs = [];
      for (const b of businesses) catalogs.push(await menusExport({ data: { code, businessId: b.id } }));
      const payload = {
        kind: "ma2-master-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        businesses: catalogs,
      };
      const stamp = new Date().toISOString().slice(0, 10);
      const file = new File([JSON.stringify(payload, null, 2)], `MA2_Backup_${stamp}.json`, { type: "application/json" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> };
      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({ title: `Respaldo maestro MA² ${stamp}`, files: [file] });
        toast.success("Respaldo listo para guardar en Drive o Archivos");
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a"); a.href = url; a.download = file.name; a.click(); URL.revokeObjectURL(url);
        toast.success("Respaldo maestro descargado");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast.error(errText(e));
    } finally { setBusy(false); }
  };

  return (
    <ToolFrame embedded={embedded} open={open} onOpenChange={setOpen} trigger={<Button variant="outline" size="sm" className="rounded-xl">
          <UtensilsCrossed className="mr-1.5 size-4" />
          Tiendas web
        </Button>} className="max-h-[85vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle>Administrar tiendas</DialogTitle>
          <DialogDescription>
            Administra catálogos, accesos y permisos de cada tienda.
          </DialogDescription>
        </DialogHeader>

        {!unlocked ? (
          loadError ? (
            <div className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
              <p className="text-sm font-semibold text-destructive">No se pudieron cargar las tiendas</p>
              <p className="text-xs text-muted-foreground">{loadError}</p>
              <Button size="sm" variant="outline" onClick={() => void login()}>Reintentar</Button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-border p-5 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Cargando tiendas…
            </div>
          )
        ) : !business ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(["store","catalog","menu","directory"] as const).map(kind=><Button key={kind} onClick={()=>{setContractStart(businessToday());setContractMonths("");setCreation(kind);}} disabled={busy} size="sm" variant={kind==="store"?"default":"outline"}>
                <Plus className="size-4"/>{kind==="store"?"Crear tienda":kind==="catalog"?"Crear catálogo":kind==="menu"?"Crear menú":"Crear directorio"}
              </Button>)}
              {creation&&<Dialog open onOpenChange={open=>{if(!open&&!busy)setCreation(null);}}>
                <DialogContent className="max-h-[90dvh] overflow-y-auto">
                  <DialogHeader><DialogTitle>{serviceLabels[creation]}</DialogTitle>
                    <DialogDescription>Se crea un servicio independiente y vacío.</DialogDescription>
                  </DialogHeader>
                  <form className="grid gap-2" onSubmit={e=>{e.preventDefault();void addBusiness(new FormData(e.currentTarget));}}>
                    <label className="seller-field">Nombre<Input name="name" required maxLength={120}/></label>
                    <label className="seller-field">Dirección del enlace<Input name="slug" placeholder="mi-negocio" maxLength={60} pattern="[a-z0-9][a-z0-9-]{2,59}"/></label>
                    <label className="seller-field">Nombre del propietario<Input name="ownerName" maxLength={120}/></label>
                    <label className="seller-field">Correo del propietario<Input type="email" name="ownerEmail" maxLength={200}/></label>
                    <label className="seller-field">Teléfono<Input type="tel" name="whatsapp" maxLength={40}/></label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="seller-field min-w-0">Fecha de contratación<Input className="seller-date-field" type="date" name="contractStartedOn"
                        required min="1900-01-01" max="9999-12-31" value={contractStart} onChange={event => setContractStart(event.target.value)}/></label>
                      <label className="seller-field min-w-0">Duración
                        <select className="buyer-select" value={contractMonths} onChange={event => setContractMonths(event.target.value)}>
                          <option value="">Vencimiento manual</option>
                          {[1, 2, 3, 6, 12, 24, 36].map(months => <option key={months} value={months}>
                            {months} {months === 1 ? "mes" : "meses"}
                          </option>)}
                        </select>
                      </label>
                      <label className="seller-field min-w-0">Vencimiento
                        <Input className="seller-date-field" key={contractMonths ? "automatic" : "manual"} type="date" name="expiresOn"
                          min={contractStart || undefined}
                          {...(contractMonths ? { value: calculatedExpiry, readOnly: true } : {})} />
                      </label>
                    </div>
                    <label className="seller-field">Importe contratado<Input name="renewalPrice" type="number" min={0} step="0.01"/></label>
                    <label className="seller-field">Observaciones<Textarea name="notes" rows={2} maxLength={1000}/></label>
                    <Button size="sm" disabled={busy || Boolean(contractMonths && !calculatedExpiry)}>Crear servicio</Button>
                  </form>
                </DialogContent>
              </Dialog>}
              <Button onClick={() => void masterBackup()} disabled={busy || businesses.length === 0} size="sm" variant="outline" className="rounded-xl">
                <DatabaseBackup className="mr-1.5 size-4" />
                Respaldo maestro
              </Button>
            </div>
            {businesses.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                Todavía no hay negocios. Agrega el primero para armar su menú.
              </p>
            ) : (
              <ul className="space-y-2">
                {[...businesses].sort((a, b) => Number(b.slug === "martgor-piloto-comercial") - Number(a.slug === "martgor-piloto-comercial")).map((b) => {
                  const status = businessStatus(b);
                  const c = counts[b.id] ?? { cats: 0, items: 0 };
                  return (
                    <li
                      key={b.id}
                      className="card-soft space-y-2 rounded-2xl border border-border bg-card p-3"
                    >
                      <div className="flex items-center gap-2">
                        <Store className="size-4 shrink-0 text-primary" />
                        <button
                          type="button"
                          onClick={() => void openMenu(b.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate text-sm font-semibold">{b.name}<small className="block text-muted-foreground">{b.slug === "martgor-piloto" ? "Piloto anterior" : b.slug === "martgor-piloto-comercial" ? "Piloto comercial" : b.serviceKind ? serviceLabels[b.serviceKind] : "Registro anterior"}</small></span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {b.ownerName || "Sin dueño"} · {b.whatsapp || "sin WhatsApp"}
                          </span>
                        </button>
                        {b.serviceKind === "store" && shopActions(b)}
                        <Badge
                          variant={status === "activo" ? "default" : "secondary"}
                          className="shrink-0 capitalize"
                        >
                          {status}
                        </Badge>
                        {b.serviceKind !== "store" && <RemoveOption label={b.name} onRemove={() => void removeBusiness(b.id)} />}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>
                          {c.items} {b.serviceKind === "menu" ? "platillos" : b.serviceKind === "directory" ? "publicaciones" : "productos"} · {c.cats} categorías
                        </span>
                        <span>·</span>
                        <span>{b.hasAccess ? b.accessTemp ? "Acceso temporal" : "Acceso configurado" : "Acceso pendiente"}</span>
                        {b.expiresOn ? <span>· vence {b.expiresOn}</span> : null}
                      </div>
                      {b.slug && b.serviceKind !== "store" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={`/${b.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-0 break-all text-xs text-primary underline"
                          >
                            {`${origin}/${b.slug}`}
                          </a>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-xl"
                            onClick={() => {
                              void copyText(`${origin}/acceso?catalogo=${encodeURIComponent(b.slug)}`);
                              toast.success("Acceso para editar copiado");
                            }}
                          >
                            <Copy className="mr-1 size-3.5" />
                            Acceso dueño
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-xl"
                            onClick={() => {
                              void copyText(`${origin}/${b.slug}`);
                              toast.success("Link para cliente copiado");
                            }}
                          >
                            <Copy className="mr-1 size-3.5" />
                            Link cliente
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div key={business.id} className="space-y-3">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-xl px-2"
              onClick={() => setSelected(null)}
            >
              <ChevronLeft className="mr-1 size-4" />
              Todos los negocios
            </Button>

            {business.slug === "martgor-piloto" && (
              <div className="rounded-xl border p-3 text-sm">
                <p>Revisa las categorías y tarjetas copiadas de Martgor desde este panel. Configura los permisos y activa la tienda cuando esté lista para pruebas.</p>
                {business.active && !business.accessSuspended && business.features.stock_manager && (
                  <Button asChild variant="outline" size="sm" className="mt-2">
                    <a href="/tienda/martgor-piloto" target="_blank" rel="noreferrer">Abrir portal de compradores</a>
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl border bg-card p-3">
              <Store aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold">{business.name}</p>
                <p className="text-xs text-muted-foreground">{business.serviceKind ? serviceLabels[business.serviceKind] : "Registro anterior"}</p>
              </div>
              <Badge variant="secondary" className="capitalize">{businessStatus(business)}</Badge>
              {business.serviceKind === "store" ? shopActions(business) : <RemoveOption label={business.name} onRemove={() => void removeBusiness(business.id)} />}
            </div>

            <ContractCard id="shop-contract" title="Contratación y pagos" icon={Wallet}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="biz-name">Negocio</Label>
                  <Input
                    id="biz-name"
                    value={business.name}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) => (b.id === business.id ? { ...b, name: e.target.value } : b)),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="biz-owner">Dueño</Label>
                  <Input
                    id="biz-owner"
                    value={business.ownerName}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) =>
                          b.id === business.id ? { ...b, ownerName: e.target.value } : b,
                        ),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="biz-wa">WhatsApp</Label>
                  <Input
                    id="biz-wa"
                    inputMode="tel"
                    value={business.whatsapp}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) =>
                          b.id === business.id ? { ...b, whatsapp: e.target.value } : b,
                        ),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="biz-address">Dirección</Label>
                  <Input
                    id="biz-address"
                    value={business.address}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) =>
                          b.id === business.id ? { ...b, address: e.target.value } : b,
                        ),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="biz-expires">Vence el</Label>
                  <Input
                    id="biz-expires"
                    type="date"
                    value={business.expiresOn ?? ""}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) =>
                          b.id === business.id ? { ...b, expiresOn: e.target.value || null } : b,
                        ),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                </div>
                <label className="seller-field">Correo del propietario
                  <Input type="email" value={business.ownerEmail || ""} maxLength={200}
                    onChange={event => setBusinesses(prev => prev.map(item => item.id === business.id ? { ...item, ownerEmail: event.target.value } : item))}
                    onBlur={event => { if (event.currentTarget.validity.valid) void patchBusiness(business); }} />
                </label>
                <label className="seller-field min-w-0">Fecha de contratación
                  <Input className="seller-date-field" type="date" value={business.contractStartedOn || ""}
                    onChange={event => { if (event.target.value) void patchBusiness({ ...business, contractStartedOn: event.target.value }); }} />
                </label>
                <label className="seller-field">Importe contratado
                  <Input type="number" min="0" step="0.01" value={business.renewalPrice}
                    onChange={event => setBusinesses(prev => prev.map(item => item.id === business.id ? { ...item, renewalPrice: Number(event.target.value) || 0 } : item))}
                    onBlur={event => { if (event.currentTarget.validity.valid) void patchBusiness(business); }} />
                </label>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-notes">Notas</Label>
                <Textarea
                  id="biz-notes"
                  rows={2}
                  value={business.notes}
                  onChange={(e) =>
                    setBusinesses((prev) =>
                      prev.map((b) => (b.id === business.id ? { ...b, notes: e.target.value } : b)),
                    )
                  }
                  onBlur={() => void patchBusiness(business)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="biz-active"
                  checked={business.active}
                  onCheckedChange={(v) => void patchBusiness({ ...business, active: v })}
                />
                <Label htmlFor="biz-active">Servicio activo</Label>
                <Badge variant="secondary" className="ml-auto capitalize">
                  {businessStatus(business)}
                </Badge>
              </div>
              {business.serviceKind === "store" && <form key={business.id} className="grid items-end gap-2 border-t pt-3 sm:grid-cols-[8rem_1fr_auto]" onSubmit={(event) => void renewContract(event, business)}>
                <label className="seller-field">Pago recibido<Input name="amount" required type="number" min="0" step="0.01" defaultValue="0" /></label>
                <label className="seller-field">Nota de renovación<Input name="note" maxLength={300} /></label>
                <Button id="shop-renew" type="submit" size="sm" disabled={busy}>Renovar vigencia</Button>
              </form>}
            </ContractCard>

            <ContractCard id="shop-permissions" title="Permisos" icon={ShieldCheck}>
              {permissionSections.map(({ title, keys }) => (
                <details className="seller-disclosure" key={title}>
                  <summary>{title}<Badge variant="secondary">{permissionCount(keys)}/{keys.length}</Badge></summary>
                  <div className="seller-disclosure-body grid gap-2 sm:grid-cols-2">
                    {groupPermissionActions(keys)}
                    {keys.map(permissionSwitch)}
                  </div>
                </details>
              ))}
              {(business.serviceKind === "store" || business.serviceKind == null) && (
                <details className="seller-disclosure">
                  <summary>Permisos administrativos<Badge variant="secondary">{permissionCount(COMMERCIAL_FEATURES)}/{COMMERCIAL_FEATURES.length}</Badge></summary>
                  <div className="seller-disclosure-body space-y-2">
                    {groupPermissionActions(COMMERCIAL_FEATURES)}
                    {SHOP_ADMIN_PERMISSION_GROUPS.map(({ title, keys }) => (
                      <details className="seller-disclosure" key={title}>
                        <summary>{title}<Badge variant="secondary">{permissionCount(keys)}/{keys.length}</Badge></summary>
                        <div className="seller-disclosure-body grid gap-2 sm:grid-cols-2">
                          {groupPermissionActions(keys)}
                    {keys.map(permissionSwitch)}
                        </div>
                      </details>
                    ))}
                  </div>
                </details>
              )}
            </ContractCard>

            <ContractCard id="shop-owner" title="Accesos" icon={KeyRound} onToggle={setTeamOpen}>
              <p className="text-xs text-muted-foreground">
                Genera una clave temporal para que la persona propietaria establezca su contraseña al entrar.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="owner-user">Usuario</Label>
                  <Input id="owner-user" value={accessUsername} onChange={(e) => setAccessUsername(e.target.value)} placeholder="Ej. marlycliente01" autoCapitalize="none" autoCorrect="off" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="owner-pass">Contraseña</Label>
                  <div className="relative">
                    <Input id="owner-pass" type={showAccessPassword ? "text" : "password"} value={accessPassword} onChange={(e) => setAccessPassword(e.target.value)} placeholder={business.hasAccess ? "Escribe una nueva para cambiarla" : "Mínimo 6 caracteres"} className="pr-10" />
                    <Button type="button" size="icon" variant="ghost" className="absolute right-1 top-1/2 size-8 -translate-y-1/2" onClick={() => setShowAccessPassword((v) => !v)} aria-label={showAccessPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>{showAccessPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>
                  </div>
                </div>
                <div className="space-y-1.5 sm:col-start-2">
                  <Label htmlFor="owner-pass2">Confirmar contraseña</Label>
                  <Input id="owner-pass2" type={showAccessPassword ? "text" : "password"} value={accessPassword2} onChange={(e) => setAccessPassword2(e.target.value)} className={accessPassword && accessPassword2 && accessPassword !== accessPassword2 ? "border-destructive" : undefined} />
                  {accessPassword && accessPassword2 && accessPassword !== accessPassword2 ? <p className="text-xs font-medium text-destructive">Las contraseñas no coinciden.</p> : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button id="shop-issue" type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void issueOwnerAccess(business)}>Generar acceso temporal</Button>
                <Button size="sm" className="rounded-xl" onClick={() => void saveCredentials(business)} disabled={!accessUsername.trim() || !accessPassword || accessPassword !== accessPassword2}>Guardar acceso</Button>
                {business.hasAccess ? <>
                  <Button size="sm" variant="outline" className="rounded-xl" onClick={() => void patchAccess(business, { suspended: !business.accessSuspended })}>{business.accessSuspended ? "Reactivar acceso" : "Suspender acceso"}</Button>
                  <Button size="sm" variant="outline" className="rounded-xl" onClick={() => void patchAccess(business, { revoke: true })}>Quitar acceso</Button>
                </> : null}
              </div>
              {ownerSetup?.slug===business.slug&&<div className="rounded-lg border p-2 text-sm">
                <p>Comparte la clave temporal únicamente con la persona propietaria. Se le pedirá establecer su contraseña al entrar.</p>
                <p className="mt-2 break-all">Usuario: {ownerSetup.username}</p>
                <p className="break-all">Contraseña temporal: <code>{ownerSetup.password}</code></p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="outline" onClick={()=>void copyText(`${origin}${ownerBusinessPath(business, ownerSetup.username)}\nContraseña temporal: ${ownerSetup.password}`)}>Copiar acceso</Button>
                  <Button size="sm" variant="ghost" onClick={()=>setOwnerSetup(null)}>Ocultar clave</Button>
                </div>
              </div>}
              <p className="text-xs text-muted-foreground">
                {business.hasAccess ? `${business.accessSuspended ? "Suspendido" : "Activo"} · usuario: ${business.accessUsername || "pendiente"}` : "Todavía no tiene usuario y contraseña."}
              </p>
              {teamOpen && <BusinessTools code={code} business={business} onBusinessChange={updateBusiness} section="administradores" />}
            </ContractCard>

            <ContractCard title="Personalización" icon={Palette}>
                <div className="space-y-1.5">
                  <Label htmlFor="biz-logo">Logo (URL)</Label>
                  <Input
                    id="biz-logo"
                    value={business.logoUrl}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) =>
                          b.id === business.id ? { ...b, logoUrl: e.target.value } : b,
                        ),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                </div>
              <BusinessAppearanceEditor key={business.id} businessId={business.id} initial={business.appearance} />
            </ContractCard>

            <ContractCard title="Contenido comercial" icon={LayoutGrid}>
              {business.serviceKind == null && (
                <div className="space-y-1.5">
                  <Label htmlFor="biz-tabs">Pestañas autorizadas del registro anterior</Label>
                  <Input
                    id="biz-tabs"
                    type="number"
                    min={1}
                    max={50}
                    value={business.allowedSpaces}
                    onChange={(e) =>
                      setBusinesses((prev) =>
                        prev.map((b) =>
                          b.id === business.id
                            ? { ...b, allowedSpaces: Math.max(1, Number(e.target.value) || 1) }
                            : b,
                        ),
                      )
                    }
                    onBlur={() => void patchBusiness(business)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Incluye 1. Aumenta este número solo cuando le autorices una pestaña extra.
                  </p>
                </div>
              )}
            {spaces.length ? (
              <section className="space-y-2">
                <Label>Pestaña que estás editando</Label>
                <Select value={selectedSpaceId} onValueChange={setSelectedSpaceId}>
                  <SelectTrigger><SelectValue placeholder="Elige una pestaña" /></SelectTrigger>
                  <SelectContent>{spaces.map((space) => <SelectItem key={space.id} value={space.id}>{space.name}</SelectItem>)}</SelectContent>
                </Select>
              </section>
            ) : null}


            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Categorías</h3>
                <Button size="sm" variant="outline" className="rounded-xl" onClick={() => void addCategory(null)}>
                  <Plus className="mr-1 size-4" />
                  Agregar
                </Button>
              </div>
              {mainCategories.map((c) => (
                <div key={c.id} className="rounded-2xl border p-2">
                  <div className="flex items-center gap-2">
                    <Input value={c.name} aria-label="Nombre de la categoría" onChange={(e) => setCategories((prev) => prev.map((x) => x.id === c.id ? { ...x, name: e.target.value } : x))} onBlur={() => void patchCategory(c)} />
                    <Button variant="outline" size="sm" className="shrink-0" onClick={() => void addCategory(c.id)}><Plus className="size-4" /> Subsección</Button>
                    <RemoveOption label={c.name} onRemove={() => void removeCategory(c.id)} />
                  </div>
                  <div className="ml-4 mt-2 space-y-2">
                    {spaceCategories.filter((sub) => sub.parentId === c.id).map((sub) => (
                      <div key={sub.id} className="flex items-center gap-2">
                        <Input value={sub.name} aria-label="Nombre de la subsección" onChange={(e) => setCategories((prev) => prev.map((x) => x.id === sub.id ? { ...x, name: e.target.value } : x))} onBlur={() => void patchCategory(sub)} />
                        <Button variant="outline" size="sm" className="shrink-0" onClick={() => void copyExistingCardsToSubsection(sub.id)}>Agregar 3 tarjetas</Button>
                        <RemoveOption label={sub.name} onRemove={() => void removeCategory(sub.id)} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{contentLabel}</h3>
                <Button size="sm" variant="outline" className="rounded-xl" onClick={addItem}>
                  <Plus className="mr-1 size-4" />
                  Agregar
                </Button>
              </div>
              {spaceItems.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                  Aún no hay contenido en esta sección.
                </p>
              ) : null}
              {spaceItems.map((it) => (
                <div
                  key={it.id}
                  className="card-soft space-y-2 rounded-2xl border border-border bg-card p-3"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      value={it.name}
                      aria-label={`Nombre · ${contentLabel}`}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x)),
                        )
                      }
                      onBlur={() => void patchItem(it)}
                    />
                    <RemoveOption label={it.name} onRemove={() => void removeItem(it.id)} />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Precio (MXN)</Label>
                      <Input
                        inputMode="decimal"
                        value={String(it.price)}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === it.id
                                ? { ...x, price: Math.max(0, Number(e.target.value) || 0) }
                                : x,
                            ),
                          )
                        }
                        onBlur={() => void patchItem(it)}
                      />
                      <p className="text-[11px] text-muted-foreground">{money(it.price)}</p>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Precio en texto</Label>
                      <Input
                        value={it.priceText}
                        placeholder="Ej. desde $80"
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === it.id ? { ...x, priceText: e.target.value } : x,
                            ),
                          )
                        }
                        onBlur={() => void patchItem(it)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Categoría</Label>
                      <Select
                        value={it.categoryId ?? "none"}
                        onValueChange={(v) =>
                          void patchItem({ ...it, categoryId: v === "none" ? null : v })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Sin categoría" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin categoría</SelectItem>
                          {spaceCategories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.parentId ? "↳ " : ""}{c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Imagen</Label>
                      <Input
                        value={it.imageUrl}
                        placeholder="URL de imagen"
                        onChange={(e) => setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, imageUrl: e.target.value } : x))}
                        onBlur={() => void patchItem(it)}
                      />
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium">
                        <ImagePlus className="size-4" /> Subir desde galería
                        <input className="hidden" type="file" accept="image/*" onChange={async (e) => {
                          const file=e.target.files?.[0]; e.currentTarget.value=""; if(!file) return;
                          try { const imageUrl=(await saveLibraryImage(file)).dataUrl; const next={...it,imageUrl}; setItems((prev)=>prev.map((x)=>x.id===it.id?next:x)); await patchItem(next); toast.success("Imagen guardada en Supabase y visible en el enlace público"); } catch(err) { toast.error(err instanceof Error?err.message:"No se pudo subir la imagen"); }
                        }} />
                      </label>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">WhatsApp de esta tarjeta</Label>
                      <Input inputMode="tel" value={it.whatsapp} placeholder="Vacío = WhatsApp general" onChange={(e) => setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, whatsapp: e.target.value } : x))} onBlur={() => void patchItem(it)} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Mensaje de WhatsApp</Label>
                      <Input value={it.whatsappMessage} placeholder="Vacío = mensaje automático" onChange={(e) => setItems((prev) => prev.map((x) => x.id === it.id ? { ...x, whatsappMessage: e.target.value } : x))} onBlur={() => void patchItem(it)} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Descripción</Label>
                    <Textarea
                      rows={2}
                      value={it.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x) =>
                            x.id === it.id ? { ...x, description: e.target.value } : x,
                          ),
                        )
                      }
                      onBlur={() => void patchItem(it)}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={it.available}
                      onCheckedChange={(v) => void patchItem({ ...it, available: v })}
                      aria-label="Disponible"
                    />
                    <span className="text-sm text-muted-foreground">Disponible</span>
                  </div>
                </div>
              ))}
            </section>
            </ContractCard>

            <ContractCard title="Enlaces" icon={Link2}>
              <div className="space-y-1.5">
                <Label htmlFor="biz-slug">Enlace público</Label>
                <Input
                  id="biz-slug"
                  readOnly={isCommercialPilot(business.slug)}
                  value={business.slug}
                  placeholder="tacos-don-beto"
                  onChange={(e) =>
                    setBusinesses((prev) =>
                      prev.map((b) => (b.id === business.id ? { ...b, slug: e.target.value } : b)),
                    )
                  }
                  onBlur={() => void patchBusiness(business)}
                />
                {business.slug ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={publicBusinessPath(business)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 break-all text-xs text-primary underline"
                    >
                      {`${origin}${publicBusinessPath(business)}`}
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => {
                        void copyText(`${origin}${ownerBusinessPath(business)}`);
                        toast.success("Acceso para editar copiado");
                      }}
                    >
                      <Copy className="mr-1 size-3.5" />
                      Acceso dueño
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => {
                        void copyText(`${origin}${customerBusinessPath(business)}`);
                        toast.success("Link para cliente copiado");
                      }}
                    >
                      <Copy className="mr-1 size-3.5" />
                      Link cliente
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Se genera solo con el nombre del negocio al guardar.
                  </p>
                )}
              </div>
            </ContractCard>

            <ContractCard title="Notificaciones" icon={Bell}>
              <p className="text-sm">{business.features.notices ? "Avisos habilitados" : "Avisos deshabilitados"}</p>
              <label className="seller-field">Plantilla de WhatsApp
                <Textarea rows={2} maxLength={1000} value={business.whatsappTemplate}
                  onChange={event => setBusinesses(prev => prev.map(item => item.id === business.id ? { ...item, whatsappTemplate: event.target.value } : item))}
                  onBlur={() => void patchBusiness(business)} />
              </label>
            </ContractCard>

            <ContractCard title="Respaldos" icon={DatabaseBackup} onToggle={setBackupOpen}>
              {backupOpen && <BusinessTools code={code} business={business} onBusinessChange={updateBusiness} section="respaldos" />}
            </ContractCard>

            <ContractCard title="Historial" icon={History} onToggle={setHistoryOpen}>
              {historyOpen && <BusinessTools code={code} business={business} onBusinessChange={updateBusiness} section="historial" />}
            </ContractCard>
          </div>
        )}
    </ToolFrame>
  );
}
