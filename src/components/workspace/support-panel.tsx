import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  Check,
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
import { businessToday } from "@/lib/stock/duration";
import { money, phoneNumber, validWhatsApp, type OpsRecord } from "@/lib/workspace/model";
import {
  supportCreate,
  supportDetails,
  supportOpenEvidence,
  supportPrepareReplacement,
  supportReplacementLink,
  supportSaveEvidence,
  supportTargets,
  supportUpdate,
} from "@/lib/support/support.functions";

type Target = { stockId?: string; clientId?: string; provider?: string };
const ReportContext = createContext<((target: Target) => void) | null>(null);
const code = () => getSavedCode();
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "No se pudo completar la operación.";

export function ReportAccountButton({ stockId, clientId, provider }: Target) {
  const open = useContext(ReportContext);
  if (!open || (!stockId && !clientId && !provider)) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => open({ stockId, clientId, provider })}
    >
      <Flag className="size-4" />
      Reportar cuenta
    </Button>
  );
}

export function ReportAccountProvider({
  children,
  onReported,
}: {
  children: ReactNode;
  onReported: (id: string) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  return (
    <ReportContext.Provider value={setTarget}>
      {children}
      {target && (
        <ReportDialog
          target={target}
          close={() => setTarget(null)}
          onReported={(id) => {
            setTarget(null);
            onReported(id);
          }}
        />
      )}
    </ReportContext.Provider>
  );
}

function ReportDialog({
  target,
  close,
  onReported,
}: {
  target: Target;
  close: () => void;
  onReported: (id: string) => void;
}) {
  const [options, setOptions] = useState<Awaited<ReturnType<typeof supportTargets>>>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void supportTargets({ data: { code: code(), ...target } })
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
  }, [target]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reportar cuenta</DialogTitle>
          <DialogDescription>
            La cuenta se bloqueará para nuevas ventas. El reporte y sus evidencias son internos.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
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
                toast.success("Cuenta en Soporte");
                onReported(result.id);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="seller-field">
              Cuenta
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
            </label>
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
            <label className="seller-field">
              Problema
              <Input
                required
                name="failure"
                minLength={3}
                maxLength={1000}
                placeholder="Ej. Sin suscripción"
              />
            </label>
            <label className="seller-field">
              Observaciones internas
              <Textarea name="notes" maxLength={3000} rows={2} />
            </label>
            <Button size="sm" disabled={busy || !selected}>
              Guardar reporte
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
}: {
  records: OpsRecord[];
  initialId: string;
  reload: () => Promise<void>;
}) {
  const cases = records.filter((r) => r.supportStockId);
  const [closed, setClosed] = useState(false);
  const [search, setSearch] = useState("");
  const visible = cases.filter(
    (r) =>
      (closed || r.status !== "resolved") &&
      [r.title, r.data.provider, r.data.clientName, r.data.failure]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-0 flex-1"
          type="search"
          placeholder="Buscar en Soporte"
          aria-label="Buscar en Soporte"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          size="sm"
          variant={closed ? "default" : "outline"}
          aria-pressed={closed}
          onClick={() => setClosed((v) => !v)}
        >
          Ver cerrados
        </Button>
      </div>
      {visible.map((report) => (
        <SupportCard
          key={report.id}
          report={report}
          initialOpen={initialId === report.id}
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
  result: { id: string; token: string; accessPassword?: string },
) {
  return `Reposición · ${title}\n${location.origin}/e/${result.id}?t=${encodeURIComponent(result.token)}\nClave del documento: ${result.accessPassword}`;
}

function SupportCard({
  report,
  initialOpen,
  reload,
}: {
  report: OpsRecord;
  initialOpen: boolean;
  reload: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(initialOpen);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof supportDetails>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [replacement, setReplacement] = useState(false);
  const [replacementResult, setReplacementResult] = useState("");
  const info = report.data;
  const open = report.status !== "resolved";
  const getDetails = async () => {
    const result = await supportDetails({ data: { code: code(), caseId: report.id } });
    setDetail(result);
    setDetailError("");
    return result;
  };
  const act = async (
    action: Parameters<typeof supportUpdate>[0]["data"]["action"],
    note?: string,
  ) => {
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
  const state =
    report.status === "resolved"
      ? "Cerrada"
      : report.status === "in_progress"
        ? "En seguimiento"
        : "Pendiente";
  const publicText = [
    "Plataforma: " + report.title,
    ...(info.failedOn ? ["Fecha de falla: " + info.failedOn] : []),
    "Problema: " + info.failure,
  ].join("\n");
  const provider = validWhatsApp(info.providerPhone || "") ? phoneNumber(info.providerPhone) : "";
  const client = validWhatsApp(info.supportClientPhone || "")
    ? phoneNumber(info.supportClientPhone)
    : "";
  const whatsapp = provider || client;
  const whatsappText = provider
    ? publicText
    : `Hola ${info.clientName || ""}. Estoy dando seguimiento a tu servicio de ${report.title}.`;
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
        <span className="min-w-0 flex-1">
          <strong className="block break-words text-sm">{report.title}</strong>
          <span className="block break-words text-xs text-muted-foreground">
            {[info.provider, info.failure].filter(Boolean).join(" · ")}
          </span>
          <span className="block text-xs text-muted-foreground">
            {[info.clientName, info.failedOn].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs">
          <span
            aria-hidden
            className={`size-2 rounded-full ${open ? "bg-amber-500" : "bg-emerald-500"}`}
          />
          {state}
        </span>
      </summary>
      <div className="seller-disclosure-body space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">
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
            onClick={async () => {
              setReplacementResult("");
              if (info.replacementDocumentId) {
                try {
                  setReplacementResult(
                    replacementMessage(
                      report.title,
                      await supportReplacementLink({ data: { code: code(), caseId: report.id } }),
                    ),
                  );
                } catch (e) {
                  toast.error(errorText(e));
                  return;
                }
              }
              setReplacement(true);
            }}
          >
            <RotateCw />
            Reemplazar
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !open}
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
        {replacement && (
          <Dialog
            open
            onOpenChange={(value) => {
              if (!value && !busy) setReplacement(false);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Preparar reposición</DialogTitle>
                <DialogDescription>
                  Crea una entrega protegida para el cliente. La cuenta original conserva su reporte
                  y permanece bloqueada.
                </DialogDescription>
              </DialogHeader>
              {replacementResult ? (
                <div className="space-y-2">
                  <p className="text-sm">
                    Reposición preparada. Copia el mensaje para compartirlo en privado.
                  </p>
                  <Button
                    size="sm"
                    onClick={async () => {
                      await copyText(replacementResult);
                      toast.success("Entrega copiada");
                    }}
                  >
                    Copiar entrega
                  </Button>
                </div>
              ) : (
                <form
                  className="grid gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (busy) return;
                    const values = new FormData(event.currentTarget);
                    setBusy(true);
                    try {
                      const result = await supportPrepareReplacement({
                        data: {
                          code: code(),
                          caseId: report.id,
                          username: String(values.get("username") || ""),
                          password: String(values.get("password") || ""),
                          pin: String(values.get("pin") || ""),
                          note: String(values.get("note") || ""),
                        },
                      });
                      setReplacementResult(replacementMessage(report.title, result));
                      await reload();
                      if (detail) await getDetails();
                    } catch (e) {
                      toast.error(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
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
                  <label className="seller-field">
                    Indicaciones al cliente
                    <Textarea name="note" maxLength={1000} rows={2} />
                  </label>
                  <Button size="sm" disabled={busy}>
                    Preparar entrega
                  </Button>
                </form>
              )}
            </DialogContent>
          </Dialog>
        )}
        <p className="text-xs font-semibold text-muted-foreground">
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
            onClick={() => {
              const note = window.prompt(
                "Anota el saldo confirmado y su referencia. Se guardará en la ficha de Soporte.",
              );
              if (note?.trim()) void act("provider_credit", note.trim());
            }}
            disabled={busy}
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
            Rechazada
          </Button>
        </div>
        <details
          className="rounded-xl border p-2"
          onToggle={(event) => {
            if (event.currentTarget.open && !detail)
              void getDetails().catch((e) => setDetailError(errorText(e)));
          }}
        >
          <summary className="cursor-pointer text-xs">Datos, evidencia e historial</summary>
          <div className="mt-2 space-y-2 text-xs">
            {detailError && (
              <p role="alert" className="text-destructive">
                {detailError}
              </p>
            )}
            {detail && (
              <>
                <div className="grid gap-1 sm:grid-cols-2">
                  <span>Compra: {detail.snapshot.acquiredOn || "—"}</span>
                  <span>Entrega: {detail.snapshot.deliveredOn || "—"}</span>
                  <span>Vigencia: {detail.snapshot.expiresOn || "—"}</span>
                  <span>Vigencia proveedor: {detail.snapshot.providerExpiresOn || "—"}</span>
                  <span>Costo: {money(detail.snapshot.cost)}</span>
                  <span>Venta: {money(detail.snapshot.salePrice)}</span>
                </div>
                <p>Garantía: {detail.snapshot.warranty || "No registrada"}</p>
                <details className="rounded border px-2 py-1">
                  <summary>Credenciales originales</summary>
                  <div className="break-all py-2">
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
                          const contents = await new Promise<string>((resolve, reject) => {
                            const reader = new FileReader();
                            reader.onload = () => resolve(String(reader.result || ""));
                            reader.onerror = reject;
                            reader.readAsDataURL(file);
                          });
                          await supportSaveEvidence({
                            data: {
                              code: code(),
                              caseId: report.id,
                              fileId: crypto.randomUUID(),
                              name: file.name,
                              type: file.type as Parameters<
                                typeof supportSaveEvidence
                              >[0]["data"]["type"],
                              contents,
                            },
                          });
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
                {detail.history
                  .filter((entry) => !entry.action.includes("soporte"))
                  .map((entry) => (
                    <p key={entry.id}>
                      {entry.createdAt.slice(0, 10)} · {entry.action} · {entry.detail}
                    </p>
                  ))}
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
        <div className="flex flex-wrap items-center gap-1 border-t pt-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                const original = detail || (await getDetails());
                await copyText(
                  [
                    publicText,
                    "Correo: " + original.snapshot.username,
                    "Fecha de compra: " + (original.snapshot.acquiredOn || "Sin dato"),
                  ].join("\n"),
                );
                toast.success("Ficha copiada");
              } catch (e) {
                toast.error(errorText(e));
              }
            }}
          >
            <Copy />
            Copiar ficha
          </Button>
          {whatsapp ? (
            <Button size="sm" variant="ghost" className="text-emerald-600" asChild>
              <a
                href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(whatsappText)}`}
                target="_blank"
                rel="noopener"
                aria-label={provider ? "WhatsApp del proveedor" : "WhatsApp del cliente"}
              >
                <MessageCircle />
                WhatsApp
              </a>
            </Button>
          ) : (
            <Button size="sm" variant="ghost" disabled title="No hay teléfono registrado">
              <MessageCircle />
              WhatsApp
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="ml-auto size-8"
                aria-label="Más acciones de Soporte"
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {info.replacementDocumentId && (
                <DropdownMenuItem
                  onSelect={async () => {
                    try {
                      const result = await supportReplacementLink({
                        data: { code: code(), caseId: report.id },
                      });
                      await copyText(replacementMessage(report.title, result));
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
