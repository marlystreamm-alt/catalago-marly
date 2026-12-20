import { ClientPicker, type ClientChoice } from "./client-picker";
import { credentialsWhatsAppUrl } from "@/lib/stock/delivery-panel";
import { remainingService, replacementChoice, replacementLabel, replacementText } from "@/lib/support/replacement";
import { customerWarrantyQuote } from "@/lib/support/customer-warranty";
import { reportStage, reportStages } from "@/lib/support/report-stage";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Boxes,
  Check,
  KeyRound,
  ShieldCheck,
  UserRound,
  Copy,
  Ellipsis,
  Flag,
  MessageCircle,
  PackageCheck,
  RotateCw,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copyText } from "@/lib/browser/clipboard";
import { getSavedCode } from "@/lib/notify/client";
import { ProviderCreditDialog } from "./provider-support";
import { DeliveryDates } from "./delivery-dates";
import { StockPlatformMark } from "./stock-platform-mark";
import { supportProviderDraft } from "@/lib/support/provider-support.functions";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { businessToday } from "@/lib/stock/duration";
import { money, phoneNumber, validWhatsApp, type OpsRecord } from "@/lib/workspace/model";
import { opsGet } from "@/lib/workspace/operations.functions";
import {
  supportCreate,
  supportDetails,
  supportCustomerWarranty,
  supportCustomerRefund,
  supportFamilyHold,
  supportOpenEvidence,
  supportPrepareReplacement,
  supportReplacementOptions,
  supportReplacementSummary,
  supportReplacementLink,
  supportSaveEvidence,
  supportTargets,
  supportUpdate,
  type SupportAction,
  type SupportEvidenceType,
} from "@/lib/support/support.functions";

async function saveEvidence(caseId: string, file: File) {
  if (file.size > 3_000_000) throw new Error("El archivo supera 3 MB.");
  const contents = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsDataURL(file);
  });
  return supportSaveEvidence({data:{code:code(),caseId,fileId:crypto.randomUUID(),name:file.name,
    type:file.type as SupportEvidenceType,contents}});
}

function CustomerWarrantyForm({caseId,onDone}:{caseId:string;onDone:()=>Promise<void>}) {
  const [source,setSource]=useState<Awaited<ReturnType<typeof supportCustomerWarranty>>>();
  const [days,setDays]=useState(25);
  const [override,setOverride]=useState("");
  const [exception,setException]=useState("");
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  useEffect(()=>{
    let active=true;
    void supportCustomerWarranty({data:{code:code(),caseId}}).then(data=>{
      if(active){setDays(data.defaultDays);setSource(data);}
    }).catch(cause=>{if(active)setError(errorText(cause));});
    return ()=>{active=false;};
  },[caseId]);
  const quote=source ? customerWarrantyQuote(source.deliveredOn,source.reportedOn,source.paidCents,days) : null;
  if(!quote || !source) return <p role="status">{error || "Consultando la venta original…"}</p>;
  const cents=override==="" ? quote.suggestedCents : Math.round(Number(override)*100);
  return <form className="grid gap-3" onSubmit={async event=>{
    event.preventDefault();
    if(saving || !Number.isSafeInteger(cents) || cents<1 || (!quote.eligible && !exception.trim())) return;
    setSaving(true);setError("");
    try {
      await supportCustomerRefund({data:{code:code(),caseId,days,cents,exception}});
      await onDone();toast.success("Saldo a favor del cliente registrado");
    } catch(cause){setError(errorText(cause));}
    finally{setSaving(false);}
  }}>
    <p>Pagó {money(source.paidCents/100)} · Reportado el {deliveryDateLabel(source.reportedOn)}</p>
    <label className="seller-field">Base de garantía
      <select className="buyer-select" value={days} onChange={event=>{setDays(Number(event.target.value));setOverride("");}}>
        {[...new Set([source.defaultDays,25,30])].map(value=><option key={value} value={value}>{value} días</option>)}
      </select>
    </label>
    <p className="text-sm">{quote.usedDays ?? "Sin dato"} días utilizados · {quote.remainingDays} días restantes · Sugerido {money(quote.suggestedCents/100)}</p>
    <label className="seller-field">Importe a otorgar
      <Input type="number" step="0.01" min="0" value={override || String(quote.suggestedCents/100)} onChange={event=>setOverride(event.target.value)} />
    </label>
    {!quote.eligible && <label className="seller-field">Motivo de la excepción fuera de garantía
      <Textarea required maxLength={500} value={exception} onChange={event=>setException(event.target.value)} />
    </label>}
    {error && <p role="alert">{error}</p>}
    <p className="text-xs">Esta acción abona el saldo del cliente y cierra su acceso anterior.</p>
    <Button className="min-h-11" disabled={saving || cents<1 || (!quote.eligible && !exception.trim())}>Confirmar saldo a favor</Button>
  </form>;
}

type Target = { stockId?: string; clientId?: string; provider?: string; replacement?: boolean };
const ReportContext = createContext<{
  report: (target: Target) => void;
  show: (id: string) => void;
} | null>(null);
const code = () => getSavedCode();
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "No se pudo completar la operación.";

export function ReportAccountButton({ stockId, clientId, provider, compact, replacement }: Target & { compact?: boolean }) {
  const control = useContext(ReportContext);
  if (!control || (!stockId && !clientId && !provider)) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => control.report({ stockId, clientId, provider, replacement })}
    >
      {replacement ? <RotateCw className="size-4" /> : <Flag className="size-4" />}
      {replacement ? "Reemplazar" : compact ? "Reportar" : "Reportar cuenta"}
    </Button>
  );
}

export function SupportCaseLink({ id }: { id: string }) {
  const control = useContext(ReportContext);
  if (!control) return null;
  return (
    <Button size="sm" variant="ghost" onClick={() => control.show(id)}>
      Abrir en Soporte
    </Button>
  );
}

export function ReportAccountProvider({
  children,
  clients,
  records = [],
  reload,
  onReported,
}: {
  children: ReactNode;
  clients?: ClientChoice[];
  records?: OpsRecord[];
  reload?: () => Promise<void>;
  onReported: (id: string, replacement?: boolean) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [replacementCaseId, setReplacementCaseId] = useState("");
  const [loadedCase, setLoadedCase] = useState<OpsRecord | null>(null);
  const [caseError, setCaseError] = useState("");
  const replacementCase = records.find(record => record.id === replacementCaseId && record.supportStockId)
    ?? (loadedCase?.id === replacementCaseId ? loadedCase : null);
  useEffect(() => {
    if (!replacementCaseId || replacementCase) return;
    let live = true;
    void opsGet({ data: { code: code(), id: replacementCaseId } }).then(record => {
      if (!record.supportStockId || record.module !== "reports") throw new Error("Reporte no disponible.");
      if (live) setLoadedCase(record);
    }).catch(error => { if (live) setCaseError(errorText(error)); });
    return () => { live = false; };
  }, [replacementCaseId, replacementCase]);

  function openCase(id: string) {
    setCaseError("");
    setLoadedCase(null);
    setReplacementCaseId(id);
  }

  function openTarget(next: Target) {
    if (next.replacement && next.stockId && reload) {
      const existing = records.find(record => record.module === "reports" && record.supportStockId === next.stockId && record.status !== "resolved");
      if (existing) { openCase(existing.id); return; }
    }
    setTarget(next);
  }
  return (
    <ReportContext.Provider value={{ report: openTarget, show: onReported }}>
      {children}
      {target && (
        <ReportDialog
          target={target}
          clients={clients}
          close={() => setTarget(null)}
          onReported={(id) => {
            setTarget(null);
            if (target.replacement && target.stockId && reload) {
              openCase(id);
            } else onReported(id, target.replacement);
          }}
        />
      )}
      {replacementCaseId && reload && (replacementCase
        ? <SupportCard key={replacementCaseId} report={replacementCase} initialOpen openReplacementOnLoad replacementOnly reload={reload} onCloseReplacement={() => setReplacementCaseId("")}/>
        : <Dialog open onOpenChange={open => { if (!open) setReplacementCaseId(""); }}><DialogContent>
          <DialogHeader><DialogTitle>Registrar reemplazo</DialogTitle><DialogDescription>Consultando la entrega original…</DialogDescription></DialogHeader>
          {caseError && <p role="alert" className="text-sm text-destructive">{caseError}</p>}
          <Button variant="outline" onClick={() => setReplacementCaseId("")}>Cerrar</Button>
        </DialogContent></Dialog>)}
    </ReportContext.Provider>
  );
}

function ReportDialog({
  target,
  clients,
  close,
  onReported,
}: {
  target: Target;
  clients?: ClientChoice[];
  close: () => void;
  onReported: (id: string) => void;
}) {
  const [clientId, setClientId] = useState(target.clientId || "");
  const [options, setOptions] = useState<Awaited<ReturnType<typeof supportTargets>>>([]);
  const [selected, setSelected] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void supportTargets({ data: { code: code(), ...target, clientId: clientId || undefined } })
      .then((rows) => {
        if (!live) return;
        setOptions(rows);
        setSelected(rows.length === 1 ? rows[0].id : "");
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [target, clientId]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{target.replacement ? "Registrar reemplazo" : "Reportar cuenta"}</DialogTitle>
          <DialogDescription>
            {target.replacement ? "Indica el motivo para continuar con el reemplazo de esta entrega."
              : "La cuenta se bloqueará para nuevas ventas. El reporte y sus evidencias son internos."}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {target.replacement && !target.stockId && !target.clientId && clients && (
          <ClientPicker clients={clients} value={clientId} disabled={busy} onChange={client => {
            if ((client?.id || "") === clientId) return;
            setSelected("");
            setOptions([]);
            setError("");
            setLoading(true);
            setClientId(client?.id || "");
          }} />
        )}
        {loading ? (
          <p role="status" className="text-sm">
            Consultando inventario…
          </p>
        ) : !options.length ? (
          <p className="text-sm">No hay cuentas de inventario que coincidan con esta ficha.</p>
        ) : (
          <form
            className="grid gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const item = options.find((option) => option.id === selected);
              if (!item || busy) return;
              const values = new FormData(event.currentTarget);
              setBusy(true);
              try {
                const result = await supportCreate({
                  data: {
                    code: code(),
                    stockId: item.id,
                    version: item.version,
                    failure: String(values.get("failure") || ""),
                    failedOn: String(values.get("date") || ""),
                    notes: String(values.get("notes") || ""),
                  },
                });
                const file=values.get("evidence");
                if (file instanceof File && file.size) {
                  try {await saveEvidence(result.id,file);}
                  catch (cause) {toast.warning("Reporte guardado. Puedes volver a adjuntar desde la ficha. "+errorText(cause));}
                }
                toast.success("Cuenta en Soporte");
                onReported(result.id);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {!(target.stockId && options.length === 1) && <label className="seller-field">
              {target.replacement ? "Venta o entrega original" : "Cuenta"}
              <select
                required
                className="buyer-select"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Selecciona una cuenta</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>}
            <label className="seller-field">
              Problema
              <Input
                required
                name="failure"
                value={failure}
                onChange={event => setFailure(event.target.value)}
                minLength={3}
                maxLength={1000}
                placeholder="Ej. Sin suscripción"
              />
            </label>
            {target.replacement && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Motivos frecuentes">
                {["No abre", "Contraseña incorrecta", "Sin suscripción"].map(reason =>
                  <Button type="button" size="sm" key={reason} disabled={busy}
                    className="min-h-11" variant={failure === reason ? "default" : "outline"}
                    aria-pressed={failure === reason} onClick={() => setFailure(reason)}>{reason}</Button>
                )}
              </div>
            )}
            <label className="seller-field">Evidencia privada (opcional)
              <Input type="file" name="evidence" accept="image/jpeg,image/png,image/webp,.heic,.heif,.pdf,video/mp4,video/quicktime" />
            </label>
            <details><summary className="cursor-pointer text-sm">Fecha y observaciones</summary>
              <label className="seller-field">
              Fecha de falla
              <Input
                required
                name="date"
                type="date"
                defaultValue={businessToday()}
                max={businessToday()}
              />
            </label>
              <label className="seller-field">Observaciones internas (opcional)<Textarea name="notes" maxLength={3000} rows={2} /></label>
            </details>
            <Button size="sm" disabled={busy || !selected}>
              {target.replacement ? "Continuar al reemplazo" : "Guardar reporte"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SupportPanel({
  records,
  initialId,
  reload,
  replacementId,
  selectingReplacement,
  closeReplacementPicker,
  onPickReplacement,
}: {
  records: OpsRecord[];
  initialId: string;
  reload: () => Promise<void>;
  replacementId?: string;
  selectingReplacement?: boolean;
  closeReplacementPicker?: () => void;
  onPickReplacement?: (id: string) => void;
}) {
  const control = useContext(ReportContext);
  const [originalCase, setOriginalCase] = useState("");
  const cases = records.filter((r) => r.supportStockId);
  const [filter, setFilter] = useState<"todos" | "pendiente" | "proceso" | "cerrado">("todos");
  const [search, setSearch] = useState("");
  const category = (report: OpsRecord) => report.status === "resolved" ? "cerrado"
    : reportStage(report) === "Pendiente" ? "pendiente" : "proceso";
  const visible = cases.filter(
    (r) =>
      (filter === "todos" || r.id === initialId || filter === category(r)) &&
      [r.title, r.data.provider, r.data.clientName, r.data.failure]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="space-y-2">
      {selectingReplacement && <Dialog open onOpenChange={open => { if (!open) closeReplacementPicker?.(); }}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg rounded-2xl p-3 sm:p-5">
          <DialogHeader className="pr-7 text-left">
            <DialogTitle>Registrar reemplazo</DialogTitle>
            <DialogDescription>Selecciona un reporte previo o la entrega original.</DialogDescription>
          </DialogHeader>
          <label className="seller-field">
            Reporte original
            <select className="buyer-select" value={originalCase} onChange={event => setOriginalCase(event.target.value)}>
              <option value="">Seleccionar reporte</option>
              {cases.filter(report => report.status !== "resolved" && (report.data.clientName || report.data.supportClientPhone)).map(report => (
                <option key={report.id} value={report.id}>
                  {[report.title, report.data.clientName, "#" + report.id.slice(-8)].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </label>
          <Button disabled={!originalCase} onClick={() => onPickReplacement?.(originalCase)}>Continuar</Button>
          <Button variant="outline" onClick={() => { closeReplacementPicker?.(); control?.report({ replacement: true }); }}>
            Buscar venta o entrega
          </Button>
        </DialogContent>
      </Dialog>}
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Estado del reporte">
        {([["todos","Todos"],["pendiente","Pendiente"],["proceso","En proceso"],["cerrado","Cerrado"]] as const).map(([kind,label]) => (
          <Button type="button" key={kind} size="sm" aria-pressed={filter === kind}
            className="h-auto min-w-0 flex-wrap gap-1 whitespace-normal px-1 py-1.5 text-xs"
            variant={filter === kind ? "default" : "outline"} onClick={() => setFilter(kind)}>
            {label} <span className="rounded-full bg-secondary px-1.5 text-secondary-foreground">
              {kind === "todos" ? cases.length : cases.filter(report => category(report) === kind).length}
            </span>
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-0 flex-1"
          type="search"
          placeholder="Buscar en Soporte"
          aria-label="Buscar en Soporte"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {visible.map((report) => (
        <SupportCard
          key={report.id}
          report={report}
          initialOpen={initialId === report.id}
          openReplacementOnLoad={replacementId === report.id}
          reload={reload}
        />
      ))}
      {!visible.length && (
        <p className="rounded-xl border px-3 py-2 text-sm text-muted-foreground">
          No hay reportes de inventario para este filtro.
        </p>
      )}
    </div>
  );
}

function replacementMessage(
  title: string,
  result: Awaited<ReturnType<typeof supportReplacementLink>>,
) {
  if (result.credentials !== undefined) return result.credentials;
  return `Reposición · ${title}\n${location.origin}/e/${result.id}?t=${encodeURIComponent(result.token)}\nClave del documento: ${result.accessPassword}`;
}

function SupportCard({
  report,
  initialOpen,
  reload,
  openReplacementOnLoad,
  replacementOnly = false,
  onCloseReplacement,
}: {
  report: OpsRecord;
  initialOpen: boolean;
  reload: () => Promise<void>;
  openReplacementOnLoad?: boolean;
  replacementOnly?: boolean;
  onCloseReplacement?: () => void;
}) {
  const [expanded, setExpanded] = useState(initialOpen);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof supportDetails>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [replacement, setReplacement] = useState(false);
  const [original, setOriginal] = useState<Awaited<
    ReturnType<typeof supportReplacementSummary>
  > | null>(null);
  const [originalError, setOriginalError] = useState("");
  const [replacementSource, setReplacementSource] = useState<"credentials" | "stock" | "provider">(
    "stock",
  );
  const [stockChoices, setStockChoices] = useState<Awaited<
    ReturnType<typeof supportReplacementOptions>
  > | null>(null);
  const [stockError, setStockError] = useState("");
  const [selectedStock, setSelectedStock] = useState("");
  const stockRequest = useRef(0);
  const suggested = replacementChoice(stockChoices, selectedStock);
  const expired = Boolean(original?.expiresOn && original.expiresOn < original.replacementOn);
  const canPrepare = !busy && Boolean(original) && !expired && (replacementSource !== "stock" || Boolean(suggested));
  async function loadReplacementStock() {
    const request = ++stockRequest.current;
    setReplacementSource("stock");
    setSelectedStock("");
    setStockError("");
    setStockChoices(null);
    try {
      const choices = await supportReplacementOptions({ data: { code: code(), caseId: report.id } });
      if (stockRequest.current === request) setStockChoices(choices);
    } catch (e) {
      if (stockRequest.current === request) setStockError(errorText(e));
    }
  }
  const [replacementResult, setReplacementResult] = useState("");
  const [protectReplacement, setProtectReplacement] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);
  const [customerCredit, setCustomerCredit] = useState(false);
  const [draft, setDraft] = useState<Awaited<ReturnType<typeof supportProviderDraft>> | null>(null);
  const info = report.data;
  const open = report.status !== "resolved";
  const getDetails = async () => {
    const result = await supportDetails({ data: { code: code(), caseId: report.id } });
    setDetail(result);
    setDetailError("");
    return result;
  };
  const act = async (action: SupportAction, note?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await supportUpdate({ data: { code: code(), caseId: report.id, action, note } });
      await reload();
      if (detail) await getDetails();
      toast.success("Seguimiento guardado");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const observe = () => {
    const note = window.prompt("Observación interna");
    if (note?.trim()) void act("note", note.trim());
  };
  const state = reportStage(report);
  const client = validWhatsApp(info.supportClientPhone || "")
    ? phoneNumber(info.supportClientPhone)
    : "";
  async function openDraft() {
    if (busy) return;
    setBusy(true);
    try {
      setDraft(await supportProviderDraft({ data: { code: code(), caseId: report.id } }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function openReplacement() {
              setProtectReplacement(false);
              setReplacementSource("stock");
              setReplacementResult("");
              setOriginal(null);
              setOriginalError("");
              if (info.replacementDocumentId) {
                try {
                  const ready = await supportReplacementLink({ data: { code: code(), caseId: report.id } });
                  setReplacementResult(replacementText(replacementMessage(report.title, ready), info.replacementExpiresOn));
                } catch (e) {
                  toast.error(errorText(e));
                  onCloseReplacement?.();
                  return;
                }
              }
              setReplacement(true);
              if (!info.replacementDocumentId) {
                void loadReplacementStock();
                try {
                  setOriginal(await supportReplacementSummary({
                    data: { code: code(), caseId: report.id },
                  }));
                } catch (error) {
                  setOriginalError(errorText(error));
                }
              }
  }
  useEffect(() => {
    if (openReplacementOnLoad) {
      setExpanded(true);
      void openReplacement();
    }
  }, [openReplacementOnLoad]);
  const replacementDialog = replacement && (
          <Dialog
            open
            onOpenChange={(value) => {
              if (!value && !busy) { setReplacement(false); onCloseReplacement?.(); }
            }}
          >
            <DialogContent className="max-h-[92dvh] w-[calc(100%_-_1rem)] gap-2.5 overflow-x-hidden overflow-y-auto rounded-2xl bg-card p-3 max-sm:[&_input]:text-base max-sm:[&_select]:text-base sm:p-5">
              <DialogHeader className="pr-8 text-left">
                <DialogTitle className="flex items-center gap-2"><ArrowLeftRight className="size-4 shrink-0 text-primary" aria-hidden="true" /> Registrar reemplazo</DialogTitle>
                <DialogDescription>
                  Conserva la vigencia y la garantía registradas en el reporte original.
                </DialogDescription>
              </DialogHeader>
              {replacementResult ? (
                <div className="grid gap-2">
                  <p className="break-words text-sm font-semibold" role="status">
                    {state === "Reemplazado" ? "Reemplazo entregado" : "Reemplazo preparado"} · {info.clientName || report.title}
                  </p>
                  <p className="text-sm">Se conserva la venta original. No se generó otro cobro.</p>
                  {client ? (
                    <Button type="button" className="min-h-11" disabled={busy} onClick={() =>
                      window.location.assign(credentialsWhatsAppUrl(client, replacementResult))}>
                      <MessageCircle /> Abrir WhatsApp · +{client}
                    </Button>
                  ) : <p className="text-sm">Sin WhatsApp válido. Copia la entrega para compartirla en privado.</p>}
                  <Button
                    variant="outline"
                    className="min-h-11"
                    size="sm"
                    onClick={async () => {
                      try { await copyText(replacementResult); toast.success("Entrega copiada"); }
                      catch (error) { toast.error(errorText(error)); }
                    }}
                  >
                    Copiar entrega
                  </Button>
                  {open && state !== "Reemplazado" && <>
                    <p className="text-xs text-muted-foreground">Marca la entrega solo después de enviar el mensaje.</p>
                    <Button size="sm" className="min-h-11" disabled={busy}
                      onClick={() => void act("client_replacement_sent")}><Check /> Marcar entregado</Button>
                  </>}
                </div>
              ) : (
                <form
                  className="grid min-w-0 gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (!canPrepare || !original) return;
                    const submitter = (event.nativeEvent as SubmitEvent).submitter;
                    const openChat = submitter?.getAttribute("value") === "whatsapp" && client;
                    const values = new FormData(event.currentTarget);
                    setBusy(true);
                    try {
                      const stock = suggested;
                      if (replacementSource === "stock" && !stock)
                        throw new Error("Selecciona una cuenta disponible.");
                      const choice =
                        replacementSource === "stock" && stock
                          ? { source: "stock" as const, stockId: stock.id, version: stock.version }
                          : {
                              source: "credentials" as const,
                              fromProvider: replacementSource === "provider",
                              username: String(values.get("username") || ""),
                              password: String(values.get("password") || ""),
                              pin: String(values.get("pin") || ""),
                              panelUrl: String(values.get("panelUrl") || ""),
                              panelUsername: String(values.get("panelUsername") || ""),
                              panelPassword: String(values.get("panelPassword") || ""),
                            };
                      const result = await supportPrepareReplacement({
                        data: {
                          code: code(),
                          caseId: report.id,
                          ...choice,
                          protect: protectReplacement,
                          note: String(values.get("note") || ""),
                        },
                      });
                      const message = replacementText(replacementMessage(report.title, result), original.expiresOn);
                      setReplacementResult(message);
                      try {
                        await reload();
                        if (detail) await getDetails();
                      } catch {
                        toast.warning("Reemplazo guardado. Actualiza la ficha cuando regreses.");
                      }
                      if (openChat) window.location.assign(credentialsWhatsAppUrl(client, message));
                    } catch (e) {
                      toast.error(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <section className="min-w-0 rounded-xl border p-2.5" aria-label="Entrega original">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <p className="min-w-0 break-words text-sm font-semibold">{report.title}</p>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                        Reporte #{report.id.slice(-8)}
                      </span>
                    </div>
                    <p className="mt-1 flex min-w-0 items-start gap-1.5 border-t pt-1.5 text-xs">
                      <UserRound className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span className="break-words"><b>{info.clientName || "Cliente"}</b>{client && " · +" + client}</span>
                    </p>
                  </section>
                  {original && <p className={expired ? "text-sm text-destructive" : "text-sm font-semibold text-primary"}>
                    {remainingService(original.expiresOn, original.replacementOn)} · Sin cobro adicional
                  </p>}
                  <div role="group" aria-label="Origen de la reposición" className="ma2-replacement-sources grid grid-cols-3 gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={replacementSource === "stock" ? "default" : "outline"}
                      aria-pressed={replacementSource === "stock"}
                      disabled={busy}
                      onClick={() => replacementSource !== "stock" && void loadReplacementStock()}
                    >
                      <Boxes className="size-4" aria-hidden="true" /> Desde Stock
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={replacementSource === "credentials" ? "default" : "outline"}
                      aria-pressed={replacementSource === "credentials"}
                      disabled={busy}
                      onClick={() => setReplacementSource("credentials")}
                    >
                      <KeyRound className="size-4" aria-hidden="true" /> Ingresar nueva
                    </Button>
                    <Button type="button" size="sm" disabled={busy || !info.provider}
                      variant={replacementSource === "provider" ? "default" : "outline"}
                      aria-pressed={replacementSource === "provider"} onClick={() => setReplacementSource("provider")}>
                      <Boxes className="size-4" aria-hidden="true" /> Del proveedor
                    </Button>
                  </div>
                  {replacementSource === "stock" ? (
                    <div className="min-w-0 space-y-2 rounded-xl border p-2.5">
                      {stockError || !stockChoices?.length ? (
                        <p className="text-sm" role="status">
                          {stockError || (stockChoices
                            ? "Ninguna cuenta disponible cubre toda la vigencia. Puedes ingresar una nueva o usar la del proveedor."
                            : "Buscando cuentas compatibles…")}
                        </p>
                      ) : <>
                        <p className="text-sm font-semibold">{suggested?.id === stockChoices[0].id
                          ? "Sugerida por vigencia" : "Seleccionada para el cliente"}</p>
                        <p className="break-words text-sm" aria-live="polite">
                          {suggested ? replacementLabel(suggested.label) : "Selecciona otra cuenta."}
                        </p>
                        {stockChoices.length > 1 && <label className="seller-field">
                          Cambiar cuenta · {stockChoices.length} compatibles
                          <select className="buyer-select min-w-0 w-full truncate" disabled={busy}
                            value={suggested?.id || ""} onChange={event => setSelectedStock(event.target.value)}>
                            {stockChoices.map(choice =>
                              <option key={choice.id} value={choice.id}>{replacementLabel(choice.label)}</option>)}
                          </select>
                        </label>}
                      </>}
                      {(stockError || stockChoices) && <Button type="button" variant="ghost" size="sm"
                        className="min-h-10" disabled={busy} onClick={() => void loadReplacementStock()}>
                        <RotateCw /> Actualizar disponibles
                      </Button>}
                    </div>
                  ) : (
                    <>
                      <label className="seller-field">
                        Usuario de reemplazo
                        <Input required name="username" maxLength={250} />
                      </label>
                      <label className="seller-field">
                        Contraseña de reemplazo
                        <Input
                          required
                          name="password"
                          type="password"
                          maxLength={1000}
                          autoComplete="off"
                        />
                      </label>
                      <label className="seller-field">
                        PIN del perfil
                        <Input name="pin" maxLength={60} />
                      </label>
                      <details className="rounded-lg border px-2 py-1">
                        <summary className="text-xs">Datos de panel (opcional)</summary>
                        <label className="seller-field">
                          Enlace del panel
                          <Input name="panelUrl" type="url" pattern="https://.+" maxLength={2000} />
                        </label>
                        <label className="seller-field">
                          Usuario del panel
                          <Input name="panelUsername" maxLength={250} />
                        </label>
                        <label className="seller-field">
                          Contraseña del panel
                          <Input
                            name="panelPassword"
                            type="password"
                            autoComplete="off"
                            maxLength={1000}
                          />
                        </label>
                      </details>
                    </>
                  )}
                  {original ? (
                    <>
                      <DeliveryDates
                        deliveredOn={original.replacementOn}
                        expiresOn={original.expiresOn}
                        deliveryLabel="Fecha de reemplazo"
                        expiryLabel="Vigencia original"
                      />
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ShieldCheck className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        Garantía original · {deliveryDateLabel(original.warrantyUntil) || "Sin fecha"}
                      </p>
                    </>
                  ) : originalError ? (
                    <p className="text-xs text-destructive" role="alert">{originalError}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground" role="status">Consultando vigencia original…</p>
                  )}
                  <details className="seller-disclosure">
                    <summary className="text-sm font-medium">Más opciones</summary>
                    <div className="seller-disclosure-body">
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={protectReplacement} disabled={busy}
                          onChange={event => setProtectReplacement(event.target.checked)} />
                        Entrega con documento protegido
                      </label>
                      <Textarea name="note" aria-label="Indicaciones al cliente" maxLength={1000} rows={2} />
                    </div>
                  </details>
                  {client && <Button type="submit" value="whatsapp" className="min-h-11" disabled={!canPrepare}>
                    <MessageCircle /> Confirmar y abrir WhatsApp
                  </Button>}
                  <Button type="submit" variant={client ? "outline" : "default"} className="min-h-11" disabled={!canPrepare}>
                    {busy ? "Guardando…" : client ? "Solo preparar" : "Confirmar reemplazo"}
                  </Button>
                  {client && <p className="text-xs text-muted-foreground">Tú confirmas el envío en WhatsApp.</p>}
                </form>
              )}
            </DialogContent>
          </Dialog>
        );
  if (replacementOnly) return replacementDialog || null;
  const events: { at: string; text: string; note?: string }[] = JSON.parse(
    info.supportEvents || "[]",
  );
  return (
    <details
      className="seller-disclosure"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <StockPlatformMark name={info.platform || report.title} />
        <span className="min-w-0 flex-1">
          <strong className="block break-words text-sm">{report.title}</strong>
          <span className="block break-words text-xs text-muted-foreground">
            Reporte #{report.id.slice(-8)}{info.failure ? " · " + info.failure : ""}
          </span>
          <span className="block text-xs text-muted-foreground">
            {[info.clientName, info.provider, deliveryDateLabel(info.failedOn)].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${report.status === "resolved"
          ? "bg-muted text-foreground" : report.status === "in_progress" ? "bg-secondary text-secondary-foreground"
            : "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100"}`}>
          <span
            aria-hidden
            className={`size-2 rounded-full ${open ? "bg-amber-500" : "bg-emerald-500"}`}
          />
          {state}
        </span>
      </summary>
      <div className="seller-disclosure-body space-y-2">
        <div className="overflow-x-auto" aria-label="Seguimiento del reporte">
          <ol className="grid min-w-[21rem] grid-cols-7 gap-0.5 text-center text-[.55rem] font-medium sm:text-[.65rem]">
            {reportStages.map((stage, index) => (
              <li key={stage} aria-current={stage === state ? "step" : undefined} className="relative flex min-w-0 flex-col items-center gap-1">
                {index > 0 && <span className="absolute right-1/2 top-[5px] h-px w-full bg-border" aria-hidden="true" />}
                <span className={`relative size-3 rounded-full border ${stage === state ? "border-primary bg-primary" : "bg-background"}`} aria-hidden="true" />
                <span className={stage === state ? "font-bold text-primary" : "text-muted-foreground"}>{stage}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="rounded-lg bg-secondary px-2 py-1.5 text-xs font-semibold text-secondary-foreground">
          Cliente{info.clientOutcome ? " · " + info.clientOutcome : ""}
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={
              busy ||
              (!info.replacementDocumentId &&
                (!open || (!info.clientName && !info.supportClientPhone)))
            }
            onClick={() => void openReplacement()}
          >
            <RotateCw />
            {info.replacementDocumentId ? "Ver entrega" : "Reemplazar"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !open || Boolean(info.replacementDocumentId)}
            onClick={() => {
              if (
                confirm(
                  "¿Confirmas que la cuenta original funciona? Se cerrará el reporte y se restaurará su estado según la vigencia.",
                )
              )
                void act("client_solve");
            }}
          >
            <Check />
            Solucionar
          </Button>
        </div>
        {open && !info.replacementDocumentId && client && <Button className="min-h-11" variant="outline" onClick={()=>setCustomerCredit(true)}>
          <Wallet />Saldo a favor del cliente
        </Button>}
        <Dialog open={customerCredit} onOpenChange={setCustomerCredit}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader><DialogTitle>Saldo a favor del cliente</DialogTitle></DialogHeader>
            {customerCredit && <CustomerWarrantyForm caseId={report.id} onDone={async()=>{setCustomerCredit(false);await reload();}} />}
          </DialogContent>
        </Dialog>
        {replacementDialog}
        <details className="seller-disclosure">
          <summary className="text-sm font-semibold">Falla general de perfiles</summary>
          <div className="seller-disclosure-body flex flex-wrap gap-2">
            {[true,false].map(hold=><Button key={String(hold)} size="sm" variant="outline" disabled={busy || (hold && !open)}
              onClick={async()=>{
                if (!confirm(hold ? "¿Bloquear nuevas ventas de los perfiles libres de esta cuenta?" : "¿Confirmas que se resolvió la falla general y los perfiles libres se pueden vender?")) return;
                setBusy(true);
                try {await supportFamilyHold({data:{code:code(),caseId:report.id,hold}});await reload();toast.success("Disponibilidad actualizada");}
                catch(cause){toast.error(errorText(cause));}
                finally{setBusy(false);}
              }}>{hold ? "Bloquear nuevas ventas" : "Levantar bloqueo"}</Button>)}
          </div>
        </details>
        <p className="rounded-lg bg-secondary px-2 py-1.5 text-xs font-semibold text-secondary-foreground">
          Proveedor{info.providerOutcome ? " · " + info.providerOutcome : ""}
        </p>
        <div className="grid grid-cols-3 gap-1.5 [&_button]:min-w-0 [&_button]:px-1 [&_button]:text-[11px]">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void act("provider_replace")}
            disabled={busy}
          >
            <PackageCheck className="text-emerald-600" />
            Reemplazo
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCreditOpen(true)}
            disabled={busy || info.providerCreditPosted === "yes"}
          >
            <Wallet className="text-primary" />
            Saldo a favor
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void act("provider_reject")}
            disabled={busy}
          >
            <X className="text-destructive" />
            <span className="whitespace-normal leading-tight">Garantía rechazada</span>
          </Button>
        </div>
        {creditOpen && (
          <ProviderCreditDialog
            caseId={report.id}
            onClose={() => setCreditOpen(false)}
            onSaved={reload}
          />
        )}
        {draft && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) setDraft(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reporte para {draft.name || "proveedor"}</DialogTitle>
                <DialogDescription>
                  {draft.includesPassword
                    ? "Este borrador incluye la contraseña según la configuración del proveedor. Verifica el destinatario antes de enviarlo."
                    : "Revisa el mensaje antes de abrir WhatsApp."}
                </DialogDescription>
              </DialogHeader>
              <Textarea
                aria-label="Borrador del reporte"
                rows={8}
                value={draft.text}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await copyText(draft.text);
                    toast.success("Reporte copiado");
                  }}
                >
                  Copiar
                </Button>
                {draft.phone && (
                  <Button size="sm" asChild>
                    <a
                      href={`https://wa.me/${draft.phone}?text=${encodeURIComponent(draft.text)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            </DialogContent>
          </Dialog>
        )}
        {open && <details className="seller-disclosure">
          <summary>Actualizar estado</summary>
          <div className="seller-disclosure-body grid grid-cols-3 gap-1.5">
            <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal" disabled={busy} onClick={() => void act("review")}>En revisión</Button>
            <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal" disabled={busy} onClick={() => {
              const missing = prompt("Información que falta en el reporte");
              if (missing?.trim()) void act("need_info", missing.trim());
            }}>Requiere información</Button>
            <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal" disabled={busy} onClick={() => void act("process")}>En proceso</Button>
          </div>
        </details>}
        <details
          className="seller-disclosure"
          onToggle={(event) => {
            if (event.currentTarget.open && !detail)
              void getDetails().catch((e) => setDetailError(errorText(e)));
          }}
        >
          <summary className="bg-secondary text-sm font-semibold text-secondary-foreground">Datos, evidencia e historial</summary>
          <div className="seller-disclosure-body space-y-2 text-xs">
            {detailError && (
              <p role="alert" className="text-destructive">
                {detailError}
              </p>
            )}
            {detail && (
              <>
                <details className="seller-disclosure">
                  <summary className="font-semibold">Costos, entrega y garantía</summary>
                  <div className="seller-disclosure-body space-y-1">
                    <div className="grid grid-cols-2 gap-2">
                    <span>Compra: {detail.snapshot.acquiredOn || "—"}</span>
                    <span>Entrega: {detail.snapshot.deliveredOn || "—"}</span>
                    <span>Vigencia: {detail.snapshot.expiresOn || "—"}</span>
                    <span>Vigencia proveedor: {detail.snapshot.providerExpiresOn || "—"}</span>
                    <span>Costo: {detail.snapshot.cost == null ? "Sin capturar" : money(detail.snapshot.cost)}</span>
                    <span>Venta: {money(detail.snapshot.salePrice)}</span>
                  </div>
                  {info.warrantyUntil && <p>Garantía hasta {info.warrantyUntil}</p>}
                  <p>Garantía: {detail.snapshot.warranty || "No registrada"}</p>
                  </div>
                </details>
                <details className="seller-disclosure">
                  <summary className="font-semibold">Credenciales originales</summary>
                  <div className="seller-disclosure-body break-all">
                    {[
                      detail.snapshot.username,
                      detail.snapshot.password,
                      detail.snapshot.profilePin,
                      detail.snapshot.panelUrl,
                      detail.snapshot.panelUsername,
                      detail.snapshot.panelPassword,
                    ]
                      .filter(Boolean)
                      .map((value, index) => (
                        <p key={index}>{value}</p>
                      ))}
                  </div>
                </details>
                <details className="seller-disclosure">
                  <summary className="font-semibold">Evidencia ({detail.evidence.length})</summary>
                  <div className="seller-disclosure-body">
                    <label className="seller-field">
                      Adjuntar evidencia interna (hasta 3 MB por archivo)
                      <Input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,.heic,.heif,video/mp4,video/quicktime,video/webm,.pdf,.doc,.docx"
                        disabled={busy}
                        onChange={async (event) => {
                          const files = Array.from(event.currentTarget.files || []);
                          event.currentTarget.value = "";
                          setBusy(true);
                          try {
                            for (const file of files) {
                              if (file.size > 3_000_000) {
                                toast.error(file.name + ": supera 3 MB");
                                continue;
                              }
                              await saveEvidence(report.id,file);
                            }
                          } catch (e) {
                            toast.error(errorText(e));
                          } finally {
                            await getDetails().catch((e) => setDetailError(errorText(e)));
                            setBusy(false);
                          }
                        }}
                      />
                    </label>
                    {detail.evidence.map((file) => (
                      <Button
                        key={file.id}
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          try {
                            const saved = await supportOpenEvidence({
                              data: { code: code(), caseId: report.id, fileId: file.id },
                            });
                            const link = document.createElement("a");
                            link.href = saved.contents;
                            link.download = saved.name;
                            link.click();
                          } catch (e) {
                            toast.error(errorText(e));
                          }
                        }}
                      >
                        {file.kind}
                      </Button>
                    ))}
                  </div>
                </details>
                <details className="seller-disclosure">
                  <summary className="font-semibold">Historial de la cuenta</summary>
                  <div className="seller-disclosure-body space-y-1">
                    {detail.history
                      .filter((entry) => !entry.action.includes("soporte"))
                      .map((entry) => (
                        <p key={entry.id}>
                          {entry.createdAt.slice(0, 10)} · {entry.action} · {entry.detail}
                        </p>
                      ))}
                  </div>
                </details>
              </>
            )}
            {info.notes && <p className="whitespace-pre-wrap">Observaciones: {info.notes}</p>}
            {events.map((event, index) => (
              <p key={event.at + index}>
                {new Date(event.at).toLocaleString("es-MX", { timeZone: "America/Monterrey" })} ·{" "}
                {event.text}
                {event.note ? " · " + event.note : ""}
              </p>
            ))}
          </div>
        </details>
        <div className="grid grid-cols-3 gap-1 border-t pt-2 [&_button]:min-w-0 [&_button]:gap-1 [&_button]:px-1 [&_button]:text-xs">
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              try {
                const reportDraft = await supportProviderDraft({
                  data: { code: code(), caseId: report.id, includePassword: false },
                });
                await copyText(reportDraft.text);
                toast.success("Ficha copiada");
              } catch (e) {
                toast.error(errorText(e));
              }
            }}
          >
            <Copy />
            Copiar ficha
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-emerald-600"
            disabled={busy}
            onClick={() => void openDraft()}
          >
            <MessageCircle /> WhatsApp
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="ghost"
              >
                <Ellipsis /> Opciones
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {info.replacementDocumentId && (
                <DropdownMenuItem
                  onSelect={async () => {
                    try {
                      await copyText(async () => replacementMessage(report.title, await supportReplacementLink({
                        data: { code: code(), caseId: report.id },
                      })));
                      toast.success("Entrega copiada");
                    } catch (e) {
                      toast.error(errorText(e));
                    }
                  }}
                >
                  Copiar reposición
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={observe}>Agregar observación</DropdownMenuItem>
              {client && (
                <DropdownMenuItem asChild>
                  <a
                    href={`https://wa.me/${client}?text=${encodeURIComponent(`Hola ${info.clientName || ""}. Estoy dando seguimiento a tu servicio de ${report.title}.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    WhatsApp del cliente
                  </a>
                </DropdownMenuItem>
              )}
              {open && (
                <DropdownMenuItem
                  onSelect={() => {
                    if (confirm("¿Cerrar el reporte y mantener la cuenta fuera de la venta?"))
                      void act("failed");
                  }}
                >
                  Cerrar sin recuperar la cuenta
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </details>
  );
}
