import { useRef, useState } from "react";
import { CalendarClock, ShieldCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ReactNode } from "react";
import { getSavedCode } from "@/lib/notify/client";
import {
  providerPostCredit,
  providerSupportHistory,
} from "@/lib/support/provider-support.functions";
import { money, type OpsRecord } from "@/lib/workspace/model";

export function ProviderCreditDialog({
  providerId,
  caseId,
  onClose,
  onSaved,
}: {
  providerId?: string;
  caseId?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ id: string; key: string } | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Saldo a favor</DialogTitle>
          <DialogDescription>
            Registra únicamente un importe confirmado por el proveedor y su referencia.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const values = new FormData(event.currentTarget);
            const cents = Math.round(Number(values.get("amount")) * 100);
            const reference = String(values.get("reference") || "").trim();
            const kind = values.get("kind") === "consumption" ? "consumption" : "credit";
            const key = JSON.stringify({ kind, cents, reference });
            if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
            setBusy(true);
            setError("");
            try {
              await providerPostCredit({
                data: {
                  code: getSavedCode(),
                  providerId,
                  caseId,
                  kind,
                  cents,
                  reference,
                  requestId: request.current.id,
                },
              });
              await onSaved();
              onClose();
              toast.success("Movimiento registrado");
            } catch (e) {
              setError(e instanceof Error ? e.message : "No se pudo registrar.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {!caseId && (
            <label className="seller-field">
              Movimiento
              <select name="kind" className="buyer-select">
                <option value="credit">Abono confirmado</option>
                <option value="consumption">Consumo confirmado</option>
              </select>
            </label>
          )}
          <label className="seller-field">
            Importe en MXN
            <Input name="amount" type="number" required min="0.01" max="1000000" step="0.01" />
          </label>
          <label className="seller-field">
            Referencia o folio
            <Input name="reference" required minLength={3} maxLength={250} />
          </label>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <Button size="sm" disabled={busy}>
            Registrar movimiento
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProviderSupportSection({
  record,
  reload,
  caseLink,
}: {
  record: OpsRecord;
  reload: () => Promise<void>;
  caseLink: (id: string) => ReactNode;
}) {
  const [history, setHistory] = useState<Awaited<ReturnType<typeof providerSupportHistory>> | null>(
    null,
  );
  const [error, setError] = useState("");
  const [posting, setPosting] = useState(false);
  const refresh = async () => {
    try {
      setHistory(
        await providerSupportHistory({ data: { code: getSavedCode(), providerId: record.id } }),
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el historial.");
    }
  };
  return (
    <details
      className="seller-disclosure my-2"
      onToggle={(event) => {
        if (event.currentTarget.open && !history) void refresh();
      }}
    >
      <summary className="bg-secondary text-secondary-foreground">
        <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1 font-semibold">Garantías y saldo a favor</span>
        <strong className="shrink-0">{money(Number(record.data.credit || 0))}</strong>
      </summary>
      <div className="seller-disclosure-body space-y-2 text-xs">
        {record.data.warrantyDays && record.data.warrantyStart && (
          <p className="flex items-start gap-1.5 rounded-lg border p-2">
            <CalendarClock className="size-4 shrink-0 text-primary" aria-hidden="true" />
            Garantía registrada de {record.data.warrantyDays} días desde {record.data.warrantyStart.toLowerCase()}.
          </p>
        )}
        {record.data.notes && <p className="whitespace-pre-wrap">{record.data.notes}</p>}
        <Button size="sm" variant="outline" onClick={() => setPosting(true)}>
          <Wallet className="size-4" aria-hidden="true" /> Registrar abono o consumo
        </Button>
        {posting && (
          <ProviderCreditDialog
            providerId={record.id}
            onClose={() => setPosting(false)}
            onSaved={async () => {
              await Promise.all([reload(), refresh()]);
            }}
          />
        )}
        {error && (
          <p role="alert">
            {error}{" "}
            <Button size="sm" variant="ghost" onClick={() => void refresh()}>
              Reintentar
            </Button>
          </p>
        )}
        {history && (
          <>
            <details className="seller-disclosure">
              <summary className="font-semibold">Historial de abonos y consumos ({history.entries.length})</summary>
              <div className="seller-disclosure-body">
                {history.entries.map((entry) => (
                  <p key={entry.id} className="break-words pt-1">
                    {new Intl.DateTimeFormat("es-MX", {
                      dateStyle: "short",
                      timeZone: "America/Monterrey",
                    }).format(new Date(entry.date))}{" "}
                    · {entry.kind === "credit" ? "Abono" : "Consumo"} · {money(entry.cents / 100)} ·{" "}
                    {entry.reference}
                  </p>
                ))}
              </div>
            </details>
            <details className="seller-disclosure">
              <summary className="font-semibold">Seguimiento de garantías ({history.cases.length})</summary>
              <div className="seller-disclosure-body">
                {history.cases.map((report) => (
                  <p key={report.id} className="break-words pt-1">
                    {report.title} · {report.failure} ·{" "}
                    {report.warrantyUntil && "Garantía hasta " + report.warrantyUntil + " · "}
                    {report.outcome || (report.status === "resolved" ? "Cerrada" : "Pendiente")}
                    {caseLink(report.id)}
                  </p>
                ))}
              </div>
            </details>
          </>
        )}
      </div>
    </details>
  );
}
