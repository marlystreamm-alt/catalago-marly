import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { financeRenewalPaymentsLoad } from "@/lib/workspace/finance.functions";
import { getSavedCode } from "@/lib/notify/client";
import { businessToday, expiresAfterMonths } from "@/lib/stock/duration";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { money } from "@/lib/workspace/model";

export function ReleaseStockForm({ date, paramount = false, onConfirm }: {
  date: string; paramount?: boolean; onConfirm: (date?: string, accessRecovered?: boolean) => Promise<boolean>;
}) {
  const today = businessToday();
  const [editing, setEditing] = useState(!date || date < today);
  const [value, setValue] = useState(date);
  const [saving, setSaving] = useState(false);
  const [accessRecovered, setAccessRecovered] = useState(false);
  return <form className="grid gap-3" onSubmit={async event => {
    event.preventDefault();
    if (saving || ((!paramount || accessRecovered) && (!value || value < today))) return;
    setSaving(true);
    try { await onConfirm(value === date || !value ? undefined : value, accessRecovered); }
    finally { setSaving(false); }
  }}>
    <div className="rounded-lg border bg-muted/25 p-2.5 text-sm">
      {editing ? <label className="seller-field">Vigencia real del proveedor
        <Input required={!paramount || accessRecovered} type="date" min={paramount && !accessRecovered ? undefined : today} value={value} onChange={event => setValue(event.target.value)} />
      </label> : <div className="flex items-center justify-between gap-2">
        <p>Vigencia del proveedor <strong className="block">{deliveryDateLabel(value)}</strong></p>
        <Button type="button" size="icon" variant="ghost" aria-label="Ajustar vigencia del proveedor"
          onClick={() => setEditing(true)}><Pencil /></Button>
      </div>}
    </div>
    {paramount ? (
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={accessRecovered} onChange={event => setAccessRecovered(event.target.checked)} />
        Confirmo que retiré el acceso anterior de Paramount.
      </label>
    ) : <p className="text-sm">Confirma que la suscripción está activa y que retiraste el acceso del cliente anterior. La unidad regresará a Stock.</p>}
    {value === today && <p className="text-xs text-muted-foreground">El proveedor vence hoy. Comprueba el acceso antes de ponerla disponible.</p>}
    {value && value < today && <p role="status" className="text-sm text-destructive">La fecha guardada ya pasó. Si la membresía sigue activa, indica la vigencia real. Si terminó, usa «Sin suscripción».</p>}
    <Button type="submit" disabled={saving || ((!paramount || accessRecovered) && (!value || value < today))}>
      {paramount && !accessRecovered ? "Dejar pendiente de recuperación" : "Confirmar liberación"}
    </Button>
  </form>;
}

export function RenewStockForm({ expiresOn, providerExpiresOn, durationMonths, onConfirm }: {
  expiresOn?: string | null; providerExpiresOn?: string | null; durationMonths: number;
  onConfirm: (date: string, moveId?: string) => Promise<boolean>;
}) {
  const today = businessToday();
  const start = expiresOn && expiresOn > today ? expiresOn : today;
  const [value, setValue] = useState(() => expiresAfterMonths(start, durationMonths));
  const [saving, setSaving] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [payments, setPayments] = useState<Awaited<ReturnType<typeof financeRenewalPaymentsLoad>>>();
  const [paymentError, setPaymentError] = useState(false);
  const [moveId, setMoveId] = useState("");
  useEffect(() => {
    if (!showPayments) return;
    let current = true;
    void financeRenewalPaymentsLoad({ data: { code: getSavedCode() } })
      .then(rows => { if (current) setPayments(rows); })
      .catch(() => { if (current) setPaymentError(true); });
    return () => { current = false; };
  }, [showPayments]);
  return <form className="grid gap-3" onSubmit={async event => {
    event.preventDefault();
    if (saving || value <= start) return;
    setSaving(true);
    try { await onConfirm(value, moveId || undefined); }
    finally { setSaving(false); }
  }}>
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Duración del cliente</legend>
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 6, 12].map(months => {
          const expiry = expiresAfterMonths(start, months);
          return <Button key={months} type="button" size="sm" aria-pressed={value === expiry}
            className="min-w-0 px-1 text-xs" variant={value === expiry ? "default" : "outline"}
            onClick={() => setValue(expiry)}>{months === 12 ? "1 año" : months === 1 ? "1 mes" : `${months} m`}</Button>;
        })}
      </div>
    </fieldset>
    <label className="seller-field">Nuevo vencimiento del cliente
      <Input required type="date" value={value} onChange={event => setValue(event.target.value)} />
    </label>
    {providerExpiresOn && providerExpiresOn < value && <p role="status" className="rounded-lg bg-amber-100 p-2 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      El proveedor vence el {deliveryDateLabel(providerExpiresOn)}, antes del nuevo vencimiento del cliente.
    </p>}
    <details onToggle={event => { if (event.currentTarget.open) setShowPayments(true); }}>
      <summary className="cursor-pointer text-sm font-medium">Vincular pago recibido</summary>
      <label className="seller-field mt-2">Ingreso registrado en Finanzas
        <select className="buyer-select min-w-0 max-w-full" value={moveId} onChange={event => setMoveId(event.target.value)}>
          <option value="">Sin pago vinculado</option>
          {payments?.map(move => <option key={move.id} value={move.id}>
            {deliveryDateLabel(move.occurred_on)} · {money(Number(move.amount_cents) / 100)} · {move.reference}
          </option>)}
        </select>
      </label>
      <p className="mt-1 text-xs text-muted-foreground">{paymentError ? "No se pudieron consultar los ingresos." :
        !payments ? "Cargando ingresos…" : !payments.length ? "No hay ingresos manuales disponibles con referencia." :
        "Selecciona el ingreso que corresponde a esta renovación."}</p>
    </details>
    <Button type="submit" disabled={saving || !value || value <= start}>Confirmar renovación</Button>
  </form>;
}
