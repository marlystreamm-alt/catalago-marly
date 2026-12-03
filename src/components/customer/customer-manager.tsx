import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { copyText } from "@/lib/browser/clipboard";
import { money, type OpsRecord, STATUS } from "@/lib/workspace/model";
import { getSavedCode } from "@/lib/notify/client";
import { mainStoreLink } from "@/lib/catalog/links";
import {
  customerManageLoad,
  customerManageReportEvidence,
  customerManageCredit,
  customerManageReset,
  customerManageReply,
  customerManageActive,
  customerManageTier,
} from "@/lib/customer/manage.functions";
const err = (e: unknown) => (e instanceof Error ? e.message : "No se pudo completar");
export function CustomerManager({
  ownerToken,
  slug,
  onAssign,
  canWallet=true,
  mode="all",
}: {
  ownerToken?: string;
  slug: string;
  records?: OpsRecord[];
  onAssign?: (id: string) => void;
  canWallet?: boolean;
  mode?: "all" | "reports" | "requests";
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof customerManageLoad>> | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [temporary, setTemporary] = useState<{ title: string; value: string; note: string } | null>(null);
  const [evidence, setEvidence] = useState<{ id: string; image: string } | null>(null);
  const [query, setQuery] = useState("");
  const requests = useRef(new Map<string, string>());
  const auth = useCallback(
    () => (ownerToken ? { ownerToken } : { code: getSavedCode() }),
    [ownerToken],
  );
  const load = useCallback(async () => {
    try {
      setData(await customerManageLoad({ data: auth() }));
      setError("");
    } catch (e) {
      setError(err(e));
    }
  }, [auth]);
  useEffect(() => {
    setEvidence(null);
    void load();
  }, [load]);
  const action = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(err(e));
      toast.error(err(e));
    } finally {
      setBusy(false);
    }
  };
  const search = query.trim().toLowerCase();
  const matches = mode!=="all" ? [] : data?.accounts.filter((account) =>
    `${account.name} ${account.email}`.toLowerCase().includes(search),
  ) ?? [];
  return (
    <section className="seller-card space-y-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <h2 className="text-sm font-bold">{mode==="reports"?"Reportes de clientes":mode==="requests"?"Pedidos por encargo":"Cuentas web"}</h2>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost"
            onClick={() => void copyText(`${location.origin}${slug === "ma2" ? mainStoreLink() : `/tienda/${encodeURIComponent(slug)}`}`)}>
            Copiar enlace
          </Button>
          <Button variant="ghost" size="icon" disabled={busy} aria-label="Actualizar clientes" onClick={() => void load()}>
            <RefreshCw />
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {temporary ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-slate-900 space-y-2">
          <p className="text-sm font-bold">{temporary.title} · entrégalo solo al titular</p>
          <code className="block break-all whitespace-pre-wrap">{temporary.value}</code>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void copyText(temporary.value)}>
              Copiar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setTemporary(null)}>
              Ocultar
            </Button>
          </div>
          <p className="text-xs">{temporary.note}</p>
        </div>
      ) : null}
      {mode==="all"&&Boolean(data?.accounts.length) && (
        <Input value={query} onChange={(event) => setQuery(event.target.value)}
          aria-label="Buscar cuentas web" placeholder="Buscar cliente o correo" />
      )}
      {mode!=="all" ? null : data?.accounts.length ? (
        <div className="grid items-start gap-2 lg:grid-cols-2">
        {matches.map((a) => (
          <details className="seller-disclosure" key={a.id}>
            <summary>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{a.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {a.active ? "Activo" : "Suspendido"}
                </span>
              </span>
              <b className="whitespace-nowrap text-sm">{money(a.balance)}</b>
            </summary>
            <div className="seller-disclosure-body space-y-3">
              <p className="text-xs break-all text-muted-foreground">{a.email}</p>
              {a.must_change && <p className="text-xs">Cambio de contraseña pendiente</p>}
            {!ownerToken && slug === "ma2" && <label className="seller-field"><span>Tipo de cliente y tarifa</span><select className="buyer-select" disabled={busy} value={a.price_tier || "retail"} onChange={e=>{const tier=e.target.value as "retail"|"reseller";if(!confirm(`¿Cambiar a ${tier==="reseller"?"Revendedor":"Cliente normal"}? Se aplicará en sus próximas compras.`))return;void action(async()=>{await customerManageTier({data:{...auth(),accountId:a.id,tier}});toast.success("Categoría actualizada");});}}><option value="retail">Cliente normal</option><option value="reseller">Revendedor</option></select></label>}
            {canWallet&&<form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget),
                  amount = Number(fields.get("amount")),
                  note = String(fields.get("note") || "");
                if (
                  !confirm(
                    `¿Confirmas que verificaste el pago y deseas abonar ${money(amount)} a ${a.name}?`,
                  )
                )
                  return;
                void action(async () => {
                  const key = a.id + ":" + amount + ":" + note;
                  let id = requests.current.get(key);
                  if (!id) {
                    id = crypto.randomUUID();
                    requests.current.set(key, id);
                  }
                  await customerManageCredit({
                    data: { ...auth(), accountId: a.id, amount, note, requestId: id },
                  });
                  toast.success("Saldo acreditado");
                });
              }}
            >
              <label className="seller-field">
                <span>Abonar saldo verificado · MXN</span>
                <Input name="amount" type="number" min="0.01" max="1000000" step="0.01" required />
              </label>
              <label className="seller-field">
                <span>Referencia de pago / motivo único</span>
                <Input name="note" minLength={3} maxLength={400} required />
              </label>
              <Button size="sm" disabled={busy || !a.active}>
                Confirmar abono
              </Button>
            </form>}
            <div className="flex flex-wrap gap-2">
              {onAssign && a.client_id ? <Button size="sm" disabled={!a.active || busy} onClick={() => onAssign(a.client_id)}>Asignar cuenta</Button> : null}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (
                    !confirm(
                      "¿Verificaste la identidad del cliente? Se cerrarán sus sesiones y se generará una contraseña temporal.",
                    )
                  )
                    return;
                  void action(async () => {
                    setTemporary({
                      title: "Acceso temporal",
                      value: (await customerManageReset({ data: { ...auth(), accountId: a.id } })).password,
                      note: "Se pedirá cambiar esta contraseña al entrar.",
                    });
                  });
                }}
              >
                Recuperar acceso
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (
                    !confirm(
                      a.active ? "¿Suspender el acceso de este cliente?" : "¿Reactivar al cliente?",
                    )
                  )
                    return;
                  void action(async () => {
                    await customerManageActive({
                      data: { ...auth(), accountId: a.id, active: !a.active },
                    });
                  });
                }}
              >
                {a.active ? "Suspender" : "Reactivar"}
              </Button>
            </div>
            </div>
          </details>
        ))}
        {!matches.length && <p className="text-sm text-muted-foreground">Sin coincidencias.</p>}
        </div>
      ) : null}
      {data && !data.accounts.length ? (
        <p className="text-sm text-muted-foreground">
          Los compradores aparecerán cuando se registren desde el enlace de tu tienda.
        </p>
      ) : null}
      {data && data.requests.length > 0 && <details className="seller-disclosure">
        <summary className="text-sm font-semibold">Reportes y solicitudes ({data.requests.length})</summary>
        <div className="seller-disclosure-body space-y-2">
        {data.requests.filter(r=>mode==="all"||(mode==="reports"?r.module==="reports"||r.module==="questions":r.module==="requests")).map((r) => (
          <details className="seller-disclosure" key={r.id}>
            <summary><span className="flex-1 text-sm font-semibold">{r.title}</span><span className="seller-badge">{STATUS[r.status] || r.status}</span></summary>
        <form
          className="seller-disclosure-body space-y-3"
          key={r.version}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const platform = String(f.get("temporaryPlatform") || "").trim();
            const username = String(f.get("temporaryUsername") || "").trim();
            const password = String(f.get("temporaryPassword") || "");
            const pin = String(f.get("temporaryPin") || "").trim();
            const hasTemporary = Boolean(platform || username || password || pin);
            if (hasTemporary && (!platform || !username || !password)) {
              toast.error("Para la reposición temporal completa plataforma, usuario y contraseña");
              return;
            }
            void action(async () => {
              const result = await customerManageReply({
                data: {
                  ...auth(),
                  id: r.id,
                  version: r.version,
                  reply: String(f.get("reply") || ""),
                  status: String(f.get("status")) as
                    "pending" | "in_progress" | "resolved" | "completed" | "cancelled",
                  ...(hasTemporary ? { temporaryReplacement: { platform, username, password, ...(pin ? { pin } : {}) } } : {}),
                },
              });
              if (result.temporaryReplacement) {
                const expires = new Intl.DateTimeFormat("es-MX", {
                  timeZone: "America/Monterrey", dateStyle: "medium", timeStyle: "short",
                }).format(new Date(result.temporaryReplacement.expiresAt));
                setTemporary({
                  title: "Reposición temporal creada · 3 días",
                  value: `Enlace: ${result.temporaryReplacement.link}\nContraseña del documento: ${result.temporaryReplacement.accessPassword}`,
                  note: `Vence ${expires}. No se descontó ni reservó inventario ni se modificó saldo.`,
                });
              }
              toast.success(result.temporaryReplacement ? "Reposición temporal protegida creada" : "Respuesta guardada");
            });
          }}
        >
          <p className="text-xs text-muted-foreground">
            {data.accounts.find((a) => a.client_id === r.clientId)?.name || "Cliente"}
          </p>
          <p className="text-sm whitespace-pre-wrap">{r.message}</p>
          {r.confirmationVersion && <p className="text-xs text-muted-foreground">Tres confirmaciones registradas</p>}
          {r.hasEvidence && <div className="space-y-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
              if (evidence?.id === r.id) setEvidence(null);
              else void action(async () => {
                const result = await customerManageReportEvidence({ data: { ...auth(), id: r.id } });
                setEvidence({ id: r.id, image: result.image });
              });
            }}>{evidence?.id === r.id ? "Ocultar captura" : "Ver captura de la falla"}</Button>
            {evidence?.id === r.id && <img className="max-h-80 max-w-full rounded-lg border object-contain" src={evidence.image} alt="Captura enviada por el cliente" />}
          </div>}

          {!ownerToken && r.module === "reports" && r.orderId && (
            <div className="rounded-xl border p-3 space-y-2">
              <p className="text-sm font-semibold">Reposición temporal · 3 días</p>
              <p className="text-xs text-muted-foreground">
                Entrega cifrada por enlace que vence a las 72 horas. No crea, reserva ni descuenta stock y no modifica saldos.
                Disponible hasta el día 18; los días 19–25 quedan para revisión de posible saldo.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="seller-field">
                  <span>Plataforma</span>
                  <Input name="temporaryPlatform" maxLength={120} placeholder="Netflix" disabled={busy} />
                </label>
                <label className="seller-field">
                  <span>Usuario</span>
                  <Input name="temporaryUsername" maxLength={200} disabled={busy} />
                </label>
                <label className="seller-field">
                  <span>Contraseña</span>
                  <Input name="temporaryPassword" type="password" maxLength={200} autoComplete="new-password" disabled={busy} />
                </label>
                <label className="seller-field">
                  <span>PIN (opcional)</span>
                  <Input name="temporaryPin" maxLength={30} disabled={busy} />
                </label>
              </div>
            </div>
          )}
          <label className="seller-field">
            <span>Respuesta para el cliente</span>
            <Textarea name="reply" defaultValue={r.reply} maxLength={2000} />
          </label>
          <label className="seller-field">
            <span>Estado</span>
            <select name="status" className="buyer-select" defaultValue={r.status}>
              {["pending", "in_progress", "resolved", "completed", "cancelled"].map((s) => (
                <option key={s} value={s}>
                  {STATUS[s] || s}
                </option>
              ))}
            </select>
          </label>
          <Button size="sm" disabled={busy}>
            Guardar respuesta
          </Button>
        </form>
          </details>
        ))}
        </div>
      </details>}
    </section>
  );
}
