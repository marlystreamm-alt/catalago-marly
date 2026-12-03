import { ReportAccountButton, SupportCaseLink } from "./support-panel";
import { ProviderSupportSection } from "./provider-support";
import { providerReportTemplate } from "@/lib/support/provider-report";
import { orderFlowLabels, type ManualOrderFlow } from "@/lib/customer/order-flow";
import { OrderDocumentButton } from "@/components/catalog/order-document-button";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {WebOrderRow} from "@/components/customer/web-orders";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Upload,
  Download,
  MessageCircle,
  Link2,
  Pencil,
  Archive,
  Trash2,
  RefreshCw,
  Settings, Globe, Wallet, History,
} from "lucide-react";
import {InventoryFilterMenu} from "./inventory-filter-menu";
import {DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuTrigger} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DEFINITIONS,
  STATUS,
  money,
  youtubeId,
  phoneNumber,
  validWhatsApp,
  isActaOrder,
  type Module,
  type OpsRecord,
  type Payload,
} from "@/lib/workspace/model";
import {
  opsSave,
  opsArchive,
  opsGet,
  opsPortalLink,
  walletPost,
  opsImportClients,
} from "@/lib/workspace/operations.functions";
import { getSavedCode } from "@/lib/notify/client";
import { customerContactTier } from "@/lib/customer/manage.functions";
import { ContactPhoneInput } from "./contact-phone-input";
import { copyText } from "@/lib/browser/clipboard";
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "No se pudo completar la operación";
export type Entry = {
  id: string;
  client_id: string;
  amount_cents: number;
  kind: string;
  note: string;
  created_at: string;
  request_id?:string;
};
export function balanceFor(entries: Entry[], id: string, debt = false) {
  return (
    entries
      .filter((e) => e.client_id === id && ["credit", "repayment"].includes(e.kind) === debt)
      .reduce((sum, e) => sum + Number(e.amount_cents), 0) / 100
  );
}
export function exportRows(rows: Record<string, unknown>[], name: string) {
  const columns = Object.keys(rows[0] || {});
  if (!columns.length) return toast.error("No hay datos para exportar");
  const cell = (x: unknown) =>
    '"' +
    String(x ?? "")
      .replace(/^[=+@\-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const body =
    "\ufeff" +
    [columns, ...rows.map((r) => columns.map((k) => r[k]))]
      .map((r) => r.map(cell).join(","))
      .join("\r\n");
  const filename = `${name}.csv`;
  const file = new File([body], filename, { type: "text/csv;charset=utf-8" });
  if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    void navigator.share({ files: [file], title: filename }).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.error("No se pudo compartir el archivo CSV");
      }
    });
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
type ManualContact = { name: string; email: string; whatsapp: string };

function OrderClientField({
  clients, value, contact, onContact, onChange,
}: {
  clients: OpsRecord[];
  value: string;
  contact: ManualContact | null;
  onContact: (contact: ManualContact | null) => void;
  onChange: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const phoneQuery = validWhatsApp(query) ? phoneNumber(query)
    : /^[+()\d\s-]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const matches = clients.filter(client =>
    !query ||
    client.title.toLowerCase().includes(query) ||
    Boolean(client.clientReference?.toLowerCase().includes(query)) ||
    Boolean(phoneQuery && phoneNumber(client.data.whatsapp || "").includes(phoneQuery)),
  );

  const selected = clients.find(client => client.id === value);
  const choices = selected && !matches.includes(selected) ? [selected, ...matches] : matches;

  return (
    <div className="seller-field">
      <Label htmlFor="order-client-search">Buscar cliente registrado</Label>
      <Input id="order-client-search" type="search" value={search}
        placeholder="Nombre, WhatsApp o referencia" onChange={e => setSearch(e.target.value)} />
      <select aria-label="Elegir cliente del pedido" value={contact ? "manual" : value} onChange={e => {
        const manual = e.target.value === "manual";
        onContact(manual ? { name: "", email: "", whatsapp: "" } : null);
        onChange(manual ? "" : e.target.value);
      }}>
        <option value="">Sin cliente asignado</option>
        <option value="manual">Registrar cliente manualmente</option>
        {value && !selected && (
          <option value={value}>Cliente vinculado</option>
        )}
        {choices.map(client => (
          <option key={client.id} value={client.id}>
            {client.title}{client.data.whatsapp ? ` · ${client.data.whatsapp}` : ""}{client.clientReference ? ` · ${client.clientReference}` : ""}
          </option>
        ))}
      </select>
      {query && !matches.length && (
        <p role="status" className="text-sm text-muted-foreground">
          No se encontraron clientes.
        </p>
      )}
      {contact && <>
        <Label htmlFor="order-contact-name">Nombre (opcional)</Label>
        <Input id="order-contact-name" value={contact.name} maxLength={160}
          onChange={e => onContact({ ...contact, name: e.target.value })} />
        <span>WhatsApp (obligatorio)</span>
        <ContactPhoneInput value={contact.whatsapp} onChange={whatsapp => {
          const matches = validWhatsApp(whatsapp)
            ? clients.filter(c => phoneNumber(c.data.whatsapp || "") === phoneNumber(whatsapp))
            : [];
          if (matches.length === 1) {
            onChange(matches[0].id);
            onContact(null);
            setSearch("");
          } else {
            if (matches.length > 1) {
              setSearch(whatsapp);
              toast.info("Hay varios clientes con ese WhatsApp. Selecciona el nombre correcto.");
            }
            onContact({ ...contact, whatsapp });
          }
        }} />
      </>}
    </div>
  );
}

export function ResourcePanel({
  module,
  records,
  entries,
  reload,
  onWallet,
  onAssign,
  clientExtras,
  clientOrigin,
  clientMatch,
  clientActivity,
  renderRows,
  initialEdit,
  onEditClose,
}: {
  module: Module;
  records: OpsRecord[];
  entries: Entry[];
  reload: () => Promise<void>;
  onAssign?: (id: string) => void;
  onWallet?: (id: string, debt?: boolean) => void;
  clientExtras?:(record:OpsRecord, section:"access"|"history"|"payments"|"options")=>ReactNode;
  clientOrigin?:(record:OpsRecord)=>string[];
  clientMatch?:(record:OpsRecord,query:string)=>boolean;
  clientActivity?:(record:OpsRecord)=>boolean;
  initialEdit?: OpsRecord;
  onEditClose?: () => void;
  renderRows?:(rows:WebOrderRow[],add:(flow?:ManualOrderFlow)=>void)=>ReactNode;
}) {
  const [clientSections,setClientSections]=useState<Record<string,string>>({});
  const def = DEFINITIONS[module];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(module === "reports" ? "pending" : "all");
  const [origin,setOrigin]=useState("all");
  const [editing, setEditing] = useState<OpsRecord | null>(null);
  const [opened, setOpened] = useState(false);
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState(def.statuses[0]);
  const [manualContact, setManualContact] = useState<ManualContact | null>(null);
  const [payload, setPayload] = useState<Payload>({});
  const [busy, setBusy] = useState(false);
  const [readingOrderFile, setReadingOrderFile] = useState(false);
  const orderFileInput = useRef<HTMLInputElement>(null);
  const [orderFileKind, setOrderFileKind] = useState<"pdf" | "image">("pdf");
  const isActa = module === "requests" && isActaOrder(title);
  const [player, setPlayer] = useState("");
  const clients = records.filter((r) => r.module === "clients");
  const names = new Map(clients.map((c) => [c.id, c.title]));
  const rows = useMemo(
    () =>
      records.filter(
        (r) =>
          r.module === module &&
          (filter === "all" || (module==="clients"&&clientActivity?(clientActivity(r)?"active":"inactive")===filter:r.status === filter) || (module === "reports" && filter === "pending" && r.status === "in_progress")) &&
          (module!=="clients"||origin==="all"||clientOrigin?.(r).includes(origin))&&
          (`${r.title} ${r.clientReference||""} ${records.find(c=>c.module==="clients" && c.id===r.data.clientId)?.title || ""} ${Object.values(r.data).join(" ")}`
            .toLowerCase()
            .includes(query.toLowerCase())||Boolean(module==="clients"&&clientMatch?.(r,query))),
      ).sort((a,b)=>module==="clients"&&clientActivity?Number(clientActivity(b))-Number(clientActivity(a)):0),
    [records, module, query, filter,origin,clientOrigin,clientMatch,clientActivity],
  );
  const fresh = (flow: ManualOrderFlow = "request") => {
    setEditing(null);
    setManualContact(module === "requests" ? { name: "", email: "", whatsapp: "" } : null);
    setTitle("");
    setStatus(module === "requests" && flow === "manual" ? "in_progress" : def.statuses[0]);
    setPayload(module === "requests" ? { requestFlow: flow } : {});
    setOpened(true);
  };
  const edit = async (r: OpsRecord) => {
    setBusy(true);
    try {
      const full = await opsGet({ data: { code: getSavedCode(), id: r.id } });
      setEditing(full);
      setManualContact(null);
      setTitle(module === "requests" ? full.data.platform || full.title : full.title);
      setStatus(full.status);
      setPayload(module === "reports" && !full.data.platform ? { ...full.data, platform: full.title } : full.data);
      setOpened(true);
    } catch (e) {
      toast.error(errorText(e));
      onEditClose?.();
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (initialEdit) void edit(initialEdit);
  }, [initialEdit]);
  return (
    <div className="space-y-4">
      {!renderRows&&<>{module === "reports" && <div className="grid grid-cols-2 gap-3">
        <div className="seller-card"><p className="text-sm text-muted-foreground">Pendientes</p><strong>{records.filter(r=>r.module==="reports" && r.status!=="resolved").length}</strong></div>
        <div className="seller-card"><p className="text-sm text-muted-foreground">Resueltos</p><strong>{records.filter(r=>r.module==="reports" && r.status==="resolved").length}</strong></div>
      </div>}
      <div className="flex items-center gap-1.5">
        <Input className="h-10 min-w-0 flex-1" aria-label={`Buscar ${def.title}`} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar…"/>
        <Button onClick={()=>fresh()} className="h-10 shrink-0 gap-1 px-2.5">
          <Plus className="size-4" />
          Agregar<span className="hidden sm:inline"> {def.singular}</span>
        </Button>
        <InventoryFilterMenu count={Number(filter!=="all")+Number(origin!=="all")} onClear={()=>{setFilter("all");setOrigin("all");}}><label className="grid gap-1 text-xs font-medium">Estado<select className="buyer-select" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos</option>{def.statuses.map(s=><option value={s} key={s}>{STATUS[s]||s}</option>)}</select></label>{module==="clients"&&clientOrigin&&<label className="grid gap-1 text-xs font-medium">Origen<select className="buyer-select" value={origin} onChange={e=>setOrigin(e.target.value)}><option value="all">Todos</option><option value="web">🌎 Tienda web</option><option value="cyberdoc">🔗 Cyberdoc</option><option value="manual">🌻 Manual</option></select></label>}</InventoryFilterMenu>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label="Opciones"><Settings className="size-4"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-56">
        {module === "clients" ? (
          <DropdownMenuItem disabled={busy} onSelect={async () => {
              setBusy(true);
              try {
                const result = await opsImportClients({ data: { code: getSavedCode() } });
                await reload();
                toast.success(`${result.count} clientes nuevos vinculados desde entregas`);
              } catch (e) {
                toast.error(errorText(e));
              } finally {
                setBusy(false);
              }
            }}>
            <Upload/>Sincronizar clientes desde entregas
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() =>
            exportRows(
              rows.map((r) => ({
                Nombre: r.title,
                Estado: STATUS[r.status] || r.status,
                Cliente: names.get(r.data.clientId) || "",
                Actualizado: r.updatedAt,
              })),
              module,
            )
          }
        >
          <Download className="size-4" />Exportar registros
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={()=>void reload()}><RefreshCw/>Actualizar</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
      </div>
      {module === "reports" ? <div className="seller-tabs">
        <button type="button" aria-pressed={filter === "pending"} className={filter === "pending" ? "active" : ""} onClick={()=>setFilter("pending")}>Pendientes</button>
        <button type="button" aria-pressed={filter === "resolved"} className={filter === "resolved" ? "active" : ""} onClick={()=>setFilter("resolved")}>Resueltos</button>
      </div> : <p className="text-xs text-muted-foreground">{rows.length} registros</p>}</>}
      {(() => {const cardRows=rows.map((r):WebOrderRow=>({flow:r.data.requestFlow==="manual"?"manual":"request",id:r.id,createdAt:r.createdAt,client:names.get(r.data.clientId)||"",whatsapp:clients.find(c=>c.id===r.data.clientId)?.data.whatsapp||"",amount:0,search:[r.id,r.title,names.get(r.data.clientId),clients.find(c=>c.id===r.data.clientId)?.data.whatsapp,...Object.values(r.data)].filter(Boolean).join(" "),content:(
            <details className="seller-disclosure" key={r.id}>
              <summary>
                <span className="min-w-0 flex-1 break-words text-sm font-semibold">{r.title}{module==="clients"&&clientOrigin&&<small className="block text-muted-foreground font-normal">{clientOrigin(r).map(o=>o==="web"?"🌎 Tienda web":o==="cyberdoc"?"🔗 Cyberdoc":"🌻 Manual").join(" · ")}</small>}{renderRows&&module==="requests"&&<small className="block text-muted-foreground font-normal">{orderFlowLabels[r.data.requestFlow==="manual"?"manual":"request"]} · {names.get(r.data.clientId)||"Cliente"}</small>}</span>
                {module==="clients"&&clientActivity?<span className="flex shrink-0 items-center gap-1.5 text-xs" title={clientActivity(r)?"Asignación reciente":"Más de un mes sin asignación"}><span className={`size-2.5 rounded-full ${clientActivity(r)?"bg-emerald-500":"bg-red-500"}`}/>{clientActivity(r)?"Activo":"Inactivo"}</span>:<span className={`seller-badge status-${r.status}`}>{STATUS[r.status] || r.status}</span>}
              </summary>
              <div className="seller-disclosure-body">
              {module === "requests" && r.status !== "cancelled" && (r.data.manualStockId || r.data.orderDocumentId || !r.data.deliveryUrl) && <OrderDocumentButton id={r.id} />}
              {names.get(r.data.clientId) && <p className="text-sm text-muted-foreground">{names.get(r.data.clientId)}</p>}
              {module === "reports" && <p className="mt-2 text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString("es-MX")}{r.data.orderId ? ` · Folio de compra ${r.data.orderId.slice(0,8)}` : ""}</p>}
              {module === "clients" ? (
                <div className="my-1 grid grid-cols-2 gap-2">
                  
                  <div className="seller-mini-stat">
                    <small>Saldo</small>
                    <b>{money(balanceFor(entries, r.id))}</b>
                  </div>
                  <div className="seller-mini-stat">
                    <small>Crédito pendiente</small>
                    <b>{money(balanceFor(entries, r.id, true))}</b>
                  </div>
                </div>
              ) : null}
              {module==="clients"&&<details className="seller-disclosure my-2"><summary>Datos de contacto</summary><div className="seller-disclosure-body">{def.fields.filter(f=>r.data[f.key]&&f.key!=="clientId").map(f=><p key={f.key} className="text-xs break-words"><span className="text-muted-foreground">{f.label}: </span>{r.data[f.key]}</p>)}</div></details>}
              {module!=="clients"&&def.fields
                .filter((f) => r.data[f.key] && f.key !== "clientId" && !(module === "providers" && ["credit","notes","reportTemplate","reportPassword","warrantyDays","warrantyStart"].includes(f.key)) && !(module === "requests" && f.key === "platform" && r.data[f.key].trim().toLowerCase() === r.title.trim().toLowerCase()))
                .slice(0, 5)
                .map((f) => (
                  <div className="mt-2" key={f.key}>
                    <small className="text-muted-foreground">{f.label}</small>
                    {module === "requests" && f.key === "deliveryUrl" ? <div><Button type="button" size="sm" variant="outline" onClick={async()=>{await copyText(r.data[f.key]);toast.success("Enlace copiado");}}>Copiar enlace de entrega</Button></div> : <p className="whitespace-pre-wrap break-words text-sm">{r.data[f.key]}</p>}
                  </div>
                ))}
              {module === "requests" && r.data.privateRequestDetails && (
                <div className="mt-2">
                  <small className="text-muted-foreground">Datos necesarios</small>
                  <p className="whitespace-pre-wrap break-words text-sm">{r.data.privateRequestDetails}</p>
                </div>
              )}
              {module === "requests" && r.data.filename && (
                <p className="mt-2 break-words text-sm">📎 {r.data.filename}</p>
              )}
              {module === "referrals" ? (
                <p className="my-2 text-sm">
                  {
                    clients.filter(
                      (c) => c.data.referrer?.toLowerCase() === r.data.code?.toLowerCase(),
                    ).length
                  }{" "}
                  clientes registrados con este código
                </p>
              ) : null}
              {r.data.filename ? <p className="my-2 text-sm">📎 {r.data.filename}</p> : null}
              {module === "clients" && <>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {([
                    ["access","Acceso web",Globe],["payments","Abonos",Wallet],
                    ["history","Historial",History],["options","Configuración",Settings],
                  ] as const).map(([section,label,Icon]) => (
                    <Button key={section} size="sm" type="button"
                      variant={clientSections[r.id]===section?"default":"outline"}
                      aria-expanded={clientSections[r.id]===section}
                      className="h-auto min-w-0 flex-col gap-1 py-2"
                      onClick={()=>setClientSections(prev=>({...prev,[r.id]:prev[r.id]===section?"":section}))}>
                      <Icon className="size-4"/><span className="text-xs">{label}</span>
                    </Button>
                  ))}
                </div>
                {clientSections[r.id]==="access"&&clientExtras?.(r,"access")}
                {clientSections[r.id]==="history"&&clientExtras?.(r,"history")}
                {clientSections[r.id]==="payments"&&clientExtras?.(r,"payments")}
                {clientSections[r.id]==="options"&&clientExtras?.(r,"options")}
              </>}
              {module==="clients"&&clientSections[r.id]==="history"&&<ReportAccountButton clientId={r.id}/>}
              {module==="providers"&&<><ProviderSupportSection record={r} reload={reload} caseLink={id=><SupportCaseLink id={id}/>}/><ReportAccountButton provider={r.title}/></>}
              <ClientActionGroup compact={module==="clients"} visible={module!=="clients"||clientSections[r.id]==="options"}><div className={module==="clients"?"grid grid-cols-4 gap-1 [&_button]:min-w-0 [&_button]:px-1 [&_button]:text-xs [&_a]:min-w-0 [&_a]:px-1 [&_a]:text-xs":"seller-actions"}>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void edit(r)}>
                  <Pencil className="size-3.5" />
                  <span>Editar</span>
                </Button>
                {r.data.whatsapp ? (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`https://wa.me/${phoneNumber(r.data.whatsapp)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="size-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  </Button>
                ) : null}
                {module === "clients" ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || r.status !== "active"}
                      onClick={async () => {
                        if (
                          !confirm(
                            "¿Generar un enlace privado de atención para este cliente? Si tenía uno, dejará de funcionar.",
                          )
                        )
                          return;
                        setBusy(true);
                        try {
                          const result = await opsPortalLink({
                            data: { code: getSavedCode(), id: r.id },
                          });
                          await copyText(
                            `${location.origin}/cliente/${result.id}?t=${encodeURIComponent(result.token)}`,
                          );
                          toast.success(
                            "Enlace privado copiado. Compártelo únicamente con este cliente.",
                          );
                          await reload();
                        } catch (e) {
                          toast.error(errorText(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Link2 className="size-3.5" />
                      <span>Enlace</span>
                    </Button>
                  </>
                ) : null}
                {module==="clients"&&<div className="col-span-4 grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-1">                    {(!r.data.shopId || r.data.shopId === "main") && <label className="min-w-0 text-xs">Tipo de cliente <select className="w-full min-w-0 text-xs"
                      disabled={busy} value={r.priceTier || "retail"}
                      onChange={async (event)=>{
                        const tier=event.target.value === "reseller" ? "reseller" : "retail";
                        setBusy(true);
                        try {
                          await customerContactTier({data:{code:getSavedCode(),clientId:r.id,tier}});
                          await reload();
                          toast.success("Tipo de cliente guardado");
                        } catch(e){toast.error(errorText(e));} finally {setBusy(false);}
                      }}>
                      <option value="retail">Cliente</option><option value="reseller">Revendedor</option>
                    </select></label>}
                    {onAssign ? <Button size="sm" disabled={busy || r.status !== "active"} onClick={() => onAssign(r.id)}>Asignar cuenta</Button> : null}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Retirar cliente"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !confirm(
                        `¿Retirar «${r.title}» del panel? Su historial de saldo se conserva.`,
                      )
                    )
                      return;
                    setBusy(true);
                    try {
                      await opsArchive({
                        data: { code: getSavedCode(), id: r.id, version: r.version },
                      });
                      await reload();
                      toast.success("Registro retirado");
                    } catch (e) {
                      toast.error(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {module==="clients"?<Trash2 className="size-4 text-destructive"/>:<><Archive className="size-3.5" />Retirar</>}
                </Button></div>}
                {module === "songs" ? (
                  <Button size="sm" onClick={() => setPlayer(youtubeId(r.data.url))}>
                    ▶ Reproducir
                  </Button>
                ) : null}
{module!=="clients"&&                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Retirar ${def.singular}`}
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !confirm(
                        `¿Retirar «${r.title}» del panel? Su historial de saldo se conserva.`,
                      )
                    )
                      return;
                    setBusy(true);
                    try {
                      await opsArchive({
                        data: { code: getSavedCode(), id: r.id, version: r.version },
                      });
                      await reload();
                      toast.success("Registro retirado");
                    } catch (e) {
                      toast.error(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Archive className="size-3.5" />Retirar
                </Button>}
              </div></ClientActionGroup>
              </div>
            </details>
          )}));return renderRows?renderRows(cardRows,fresh):cardRows.length?<div className="seller-record-grid items-start">{cardRows.map(row=>row.content)}</div>:<EmptyState icon={def.icon} title={query?"Sin resultados":`Sin ${def.title.toLowerCase()} todavía`}/>;})()}
      <Dialog
        open={opened}
        onOpenChange={(v) => {
          if (!busy && !readingOrderFile) { setOpened(v); if (!v) onEditClose?.(); }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {module === "requests" ? (editing ? "Editar pedido" : orderFlowLabels[payload.requestFlow === "manual" ? "manual" : "request"]) : `${editing ? "Editar" : "Agregar"} ${def.singular}`}
            </DialogTitle>
            <DialogDescription>{module !== "requests" ? "Completa los datos del registro."
              : payload.requestFlow === "manual" ? "Registra un producto que entregas fuera del inventario."
              : "Captura los requisitos del cliente. Registra la entrega cuando esté lista."}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || readingOrderFile) return;
              if (module === "requests" && manualContact && validWhatsApp(manualContact.whatsapp) &&
                  clients.filter(c => phoneNumber(c.data.whatsapp || "") === phoneNumber(manualContact.whatsapp)).length > 1) {
                return toast.error("Selecciona el cliente correcto antes de guardar el pedido.");
              }
              setBusy(true);
              try {
                await opsSave({
                  data: {
                    code: getSavedCode(),
                    ...(editing ? { id: editing.id, version: editing.version } : {}),
                    module,
                    ...(module === "requests" && manualContact
                      ? { manualContact: { ...manualContact, email: "" } }
                      : {}),
                    title: module === "requests" && editing?.data.platform === title ? editing.title : title,
                    status,
                    payload: module === "requests" ? { ...payload, platform: title.trim() } : payload,
                  },
                });
                setOpened(false);
                await reload();
                onEditClose?.();
                toast.success("Registro guardado");
              } catch (e) {
                toast.error(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="seller-field">
              <span>{module === "requests" ? "Producto *" : "Nombre / título *"}</span>
              <Input
                value={title}
                maxLength={160}
                required
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {module === "reports" && <label className="seller-field">
              <span>Respuesta rápida</span>
              <select className="buyer-select" value="" onChange={event=>{
                if (event.target.value) setPayload(p=>({...p,reply:event.target.value}));
              }}>
                <option value="">Elige una respuesta para editarla</option>
                <option>Recibimos tu reporte. Estamos revisando el acceso y te avisaremos aquí.</option>
                <option>Revisa los datos de acceso y sigue los pasos de la guía en Mis compras.</option>
                <option>Ya revisamos el acceso. Intenta ingresar nuevamente y avísanos si la falla continúa.</option>
              </select>
            </label>}
            {def.fields.filter(f => {
              if (module === "requests") return f.key !== "platform" && (payload.requestFlow === "manual" || !["deliveryUrl", "reply"].includes(f.key));
              if (module==="providers" && f.key==="credit" && editing) return false;
              return module !== "clients" || editing || f.key !== "email";
            }).map((f) =>
              module === "providers" && f.key === "reportTemplate" ? (
                <label className="seller-field" key={f.key}>
                  <span>{f.label}</span>
                  <Textarea rows={5} placeholder={providerReportTemplate(title)} value={payload.reportTemplate||""}
                    onChange={e=>setPayload(p=>({...p,reportTemplate:e.target.value}))}/>
                  <small>Variables: {["plataforma","tipo","tipo_corto","membresía","correo","contraseña","falla","compra","entrega","fecha_falla","vigencia","garantía_hasta"].map(key=>"{{"+key+"}}").join(" ")}</small>
                </label>
              ) : module === "requests" && f.key === "message" ? (
                <div className="space-y-2" key={f.key}>
                  <label className="seller-field">
                    <span>{payload.requestFlow==="manual"?"Notas privadas":"Datos necesarios"}</span>
                    <Textarea
                      placeholder={isActa ? "Escribe o pega la CURP" : "Escribe los datos del pedido"}
                      value={payload.privateRequestDetails ?? payload.message ?? ""}
                      maxLength={10000}
                      onChange={e => setPayload(p => ({ ...p, privateRequestDetails: e.target.value }))}
                    />
                  </label>
                  <input
                    ref={orderFileInput}
                    type="file"
                    aria-label="Seleccionar PDF o imagen"
                    className="hidden"
                    accept={orderFileKind === "pdf" ? "application/pdf" : "image/jpeg,image/png,image/webp"}
                    onChange={async e => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = "";
                      if (!file) return;
                      const accepted = orderFileKind === "pdf" ? ["application/pdf"] : ["image/jpeg", "image/png", "image/webp"];
                      if (!accepted.includes(file.type)) {
                        return toast.error("Adjunta PDF o imagen JPG, PNG o WebP");
                      }
                      if (file.size > 3_000_000) return toast.error("Máximo 3 MB");
                      setReadingOrderFile(true);
                      try {
                        const attachment = await new Promise<string>((resolve, reject) => {
                          const reader = new FileReader();
                          reader.onload = () => resolve(String(reader.result));
                          reader.onerror = () => reject(reader.error);
                          reader.readAsDataURL(file);
                        });
                        setPayload(p => ({ ...p, attachment, filename: file.name, filetype: file.type }));
                      } catch {
                        toast.error("No se pudo leer el archivo");
                      } finally {
                        setReadingOrderFile(false);
                      }
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    {(["pdf", "image"] as const).map(kind => (
                      <Button key={kind} type="button" variant="outline" disabled={busy || readingOrderFile}
                        onClick={() => {
                          const input = orderFileInput.current;
                          if (!input) return;
                          setOrderFileKind(kind);
                          input.accept = kind === "pdf" ? "application/pdf" : "image/jpeg,image/png,image/webp";
                          input.click();
                        }}>
                        <Upload className="size-4" />
                        {kind === "pdf" ? "Agregar PDF" : "Agregar imagen"}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Adjunto privado · Máximo 3 MB</p>
                  {payload.attachment && (
                    <div className="flex flex-wrap items-center gap-2">
                      <a className="break-all text-sm underline" href={payload.attachment} download={payload.filename || "documento"}>
                        {payload.filename || "Descargar adjunto"}
                      </a>
                      <Button type="button" variant="ghost" size="sm" disabled={busy || readingOrderFile}
                        onClick={() => setPayload(p => ({ ...p, attachment: "", filename: "", filetype: "" }))}>
                        Quitar
                      </Button>
                    </div>
                  )}
                </div>
              ) : module === "requests" && f.key === "clientId" ? (
              <OrderClientField key={f.key} clients={clients} value={payload.clientId || ""}
                contact={manualContact} onContact={setManualContact}
                onChange={clientId => setPayload(p => ({ ...p, clientId }))} />
            ) : (
              <label className="seller-field" key={f.key}>
                <span>
                  {f.label}
                  {f.required ? " *" : ""}
                </span>
                {module==="clients" && f.key==="whatsapp" ? (
                  <ContactPhoneInput value={payload.whatsapp||""} onChange={whatsapp=>setPayload(p=>({...p,whatsapp}))} onName={name=>{if(!title.trim())setTitle(name);}}/>
                ) : f.type === "textarea" ? (
                  <Textarea
                    value={payload[f.key] || ""}
                    maxLength={10000}
                    required={f.required}
                    onChange={(e) => setPayload((p) => ({ ...p, [f.key]: e.target.value }))}
                  />
                ) : f.type === "client" || f.type === "select" ? (
                  <select
                    value={payload[f.key] || ""}
                    required={f.required}
                    onChange={(e) => setPayload((p) => ({ ...p, [f.key]: e.target.value }))}
                  >
                    <option value="">Seleccionar</option>
                    {f.type === "client"
                      ? clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))
                      : f.options?.map((o) => <option key={o}>{o}</option>)}
                  </select>
                ) : (
                  <Input
                    type={f.type || "text"}
                    min={f.type === "number" ? 0 : undefined}
                    step={f.type === "number" ? "0.01" : undefined}
                    maxLength={1000}
                    value={
                      f.type === "datetime-local"
                        ? localDateInput(payload[f.key] || "")
                        : payload[f.key] || ""
                    }
                    required={f.required}
                    onChange={(e) =>
                      setPayload((p) => ({
                        ...p,
                        [f.key]:
                          f.type === "datetime-local" && e.target.value
                            ? new Date(e.target.value).toISOString()
                            : e.target.value,
                      }))
                    }
                  />
                )}
              </label>
            ))}
            <label className="seller-field">
              <span>Estado</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {def.statuses.map((s) => (
                  <option value={s} key={s}>
                    {STATUS[s]}
                  </option>
                ))}
              </select>
            </label>
            {["documents", "reports"].includes(module) ? (
              <div className="space-y-2">
                <Label>Adjunto privado · PDF o imagen, hasta 3 MB</Label>
                <Input
                  type="file"
                  accept={orderFileKind === "pdf" ? "application/pdf" : "image/jpeg,image/png,image/webp"}
                  disabled={busy}
                  onChange={async (e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (!file) return;
                    if (file.size > 3_000_000) return toast.error("Máximo 3 MB");
                    try {
                      const value = await new Promise<string>((resolve, reject) => {
                        const fr = new FileReader();
                        fr.onload = () => resolve(String(fr.result));
                        fr.onerror = reject;
                        fr.readAsDataURL(file);
                      });
                      setPayload((p) => ({
                        ...p,
                        attachment: value,
                        filename: file.name,
                        filetype: file.type,
                      }));
                    } catch {
                      toast.error("No se pudo leer el archivo");
                    }
                  }}
                />
                {payload.attachment ? (
                  <div className="flex gap-2">
                    <Button type="button" asChild variant="outline">
                      <a href={payload.attachment} download={payload.filename || "documento"}>
                        <Download className="size-4" />
                        {payload.filename}
                      </a>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        setPayload((p) => ({ ...p, attachment: "", filename: "", filetype: "" }))
                      }
                    >
                      Quitar
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <Button type="submit" disabled={busy || readingOrderFile}>
              {busy ? "Guardando…" : "Guardar"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(player)}
        onOpenChange={(v) => {
          if (!v) setPlayer("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tu música</DialogTitle>
            <DialogDescription>Reproducción de YouTube</DialogDescription>
          </DialogHeader>
          {player ? (
            <iframe
              title="Reproductor de música"
              src={`https://www.youtube-nocookie.com/embed/${player}`}
              className="aspect-video w-full rounded-xl"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function EmptyState({
  icon,
  title,
  description,
}: {
  icon: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="seller-empty">
      <span aria-hidden="true">{icon}</span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
    </div>
  );
}
export function WalletPanel({
  records,
  entries,
  reload,
  initialClient = "",
  debt = false,
}: {
  records: OpsRecord[];
  entries: Entry[];
  reload: () => Promise<void>;
  initialClient?: string;
  debt?: boolean;
}) {
  const clients = records.filter((r) => r.module === "clients" && r.status === "active");
  const [clientId, setClient] = useState(initialClient);
  const [kind, setKind] = useState(debt ? "credit" : "recharge");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(crypto.randomUUID());
  const filtered = entries.filter(
    (e) =>
      (!clientId || e.client_id === clientId) && ["credit", "repayment"].includes(e.kind) === debt,
  );
  const names = new Map(clients.map((c) => [c.id, c.title]));
  return (
    <div className="space-y-4">
      <div className="seller-grid">
        <article className="seller-card">
          <p className="seller-caption">
            {debt ? "Crédito pendiente registrado" : "Saldo de clientes registrado"}
          </p>
          <strong className="text-3xl">
            {money(
              entries
                .filter((e) => ["credit", "repayment"].includes(e.kind) === debt)
                .reduce((sum, e) => sum + Number(e.amount_cents) / 100, 0),
            )}
          </strong>
          <p className="text-xs text-muted-foreground mt-2">
            Control interno en MXN. Cada movimiento queda en el historial.
          </p>
        </article>
        <article className="seller-card">
          <p className="seller-caption">{debt ? "Clientes con deuda" : "Clientes con saldo"}</p>
          <strong className="text-3xl">
            {clients.filter((c) => balanceFor(entries, c.id, debt) > 0).length}
          </strong>
        </article>
      </div>
      <form
        className="seller-card space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!confirm(`¿Registrar ${money(Number(amount))} para ${names.get(clientId)}?`)) return;
          setBusy(true);
          try {
            await walletPost({
              data: {
                code: getSavedCode(),
                clientId,
                kind: kind as "credit" | "repayment" | "recharge" | "withdrawal",
                amount: Number(amount),
                note,
                requestId: request.current,
              },
            });
            request.current = crypto.randomUUID();
            setAmount("");
            setNote("");
            await reload();
            toast.success("Movimiento registrado");
          } catch (e) {
            toast.error(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3 className="font-bold">
          {debt ? "Otorgar crédito o registrar abono" : "Registrar recarga o retiro"}
        </h3>
        <div className="seller-form-grid">
          <label className="seller-field">
            <span>Cliente</span>
            <select
              value={clientId}
              required
              onChange={(e) => {
                setClient(e.target.value);
                request.current = crypto.randomUUID();
              }}
            >
              <option value="">Seleccionar cliente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="seller-field">
            <span>Movimiento</span>
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                request.current = crypto.randomUUID();
              }}
            >
              {(debt
                ? [
                    ["credit", "Crédito otorgado"],
                    ["repayment", "Abono a la deuda"],
                  ]
                : [
                    ["recharge", "Recarga confirmada"],
                    ["withdrawal", "Retiro / ajuste"],
                  ]
              ).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="seller-field">
            <span>Importe MXN</span>
            <Input
              type="number"
              required
              min="0.01"
              max="1000000"
              step="0.01"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                request.current = crypto.randomUUID();
              }}
            />
          </label>
          <label className="seller-field">
            <span>Referencia / motivo</span>
            <Input
              required
              maxLength={500}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                request.current = crypto.randomUUID();
              }}
            />
          </label>
        </div>
        <Button disabled={busy || !clients.length}>
          {busy ? "Registrando…" : "Confirmar movimiento"}
        </Button>
        <p className="text-xs text-muted-foreground">
          {debt
            ? "Los abonos reducen la deuda; no aumentan el saldo disponible."
            : "Confirma el pago recibido antes de acreditarlo. La lectura automática del banco requiere un proveedor de pagos conectado."}
        </p>
      </form>
      <section className="seller-card">
        <div className="flex flex-wrap justify-between gap-2">
          <h3 className="font-bold">Historial de movimientos</h3>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportRows(
                filtered.map((e) => ({
                  Fecha: e.created_at,
                  Cliente: names.get(e.client_id) || e.client_id,
                  Importe: Number(e.amount_cents) / 100,
                  Movimiento: e.kind,
                  Referencia: e.note,
                })),
                debt ? "creditos" : "recargas",
              )
            }
          >
            Exportar CSV
          </Button>
        </div>
        {filtered.length ? (
          <div className="seller-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Importe</th>
                  <th>Referencia</th>
                  <th>Fecha</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id}>
                    <td>{names.get(e.client_id) || "Cliente retirado"}</td>
                    <td>{money(Number(e.amount_cents) / 100)}</td>
                    <td>{e.note}</td>
                    <td>{new Date(e.created_at).toLocaleString("es-MX")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Todavía no hay movimientos registrados.
          </p>
        )}
      </section>
    </div>
  );
}

function localDateInput(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ClientActionGroup({compact,visible,children}:{compact:boolean;visible:boolean;children:import("react").ReactNode}){return visible?<div className={compact?"mt-2 rounded-lg border p-2":"mt-4"}>{children}</div>:null;}
