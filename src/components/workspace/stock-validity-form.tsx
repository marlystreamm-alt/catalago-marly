import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { financeListAccounts, financeRenewalPaymentsLoad } from "@/lib/workspace/finance.functions";
import { stockAdminReactivateStored } from "@/lib/stock/stock.functions";
import { getSavedCode } from "@/lib/notify/client";
import { businessToday, expiresAfterMonths } from "@/lib/stock/duration";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import type { RenewalPayment } from "@/lib/stock/stock.server";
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

export function RenewStockForm({ expiresOn, providerExpiresOn, durationMonths, salePrice, onConfirm }: {
  expiresOn?: string | null; providerExpiresOn?: string | null; durationMonths: number;
  salePrice?: number;
  onConfirm: (date: string, moveId?: string, payment?: RenewalPayment) => Promise<boolean>;
}) {
  const today = businessToday();
  const [paymentDate, setPaymentDate] = useState(today);
  const [fromPayment, setFromPayment] = useState(false);
  const [months, setMonths] = useState(durationMonths);
  const [override, setOverride] = useState("");
  const start = fromPayment ? paymentDate || today : expiresOn || paymentDate || today;
  const value = override || expiresAfterMonths(start, months);
  const minimum = expiresOn && expiresOn > today ? expiresOn : today;
  const [saving, setSaving] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [payments, setPayments] = useState<Awaited<ReturnType<typeof financeRenewalPaymentsLoad>>>();
  const [paymentError, setPaymentError] = useState(false);
  const [moveId, setMoveId] = useState("");
  const [recordPayment, setRecordPayment] = useState(false);
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState(salePrice ? String(salePrice) : "");
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof financeListAccounts>>>([]);
  const [accountError, setAccountError] = useState(false);
  const receipt = useRef<string | null>(null);
  const cents = Math.round(Number(amount) * 100);
  useEffect(() => {
    if (!recordPayment) return;
    let current = true;
    void financeListAccounts({ data:{code:getSavedCode()} })
      .then(rows => {if (current) {setAccounts(rows); if (rows.length===1) setAccount(rows[0].id);}})
      .catch(() => {if (current) setAccountError(true);});
    return () => {current=false;};
  },[recordPayment]);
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
    if (saving || value <= minimum || !paymentDate || paymentDate > today || (recordPayment && (!account || !Number.isSafeInteger(cents) || cents < 1))) return;
    setSaving(true);
    receipt.current ??= crypto.randomUUID();
    try { await onConfirm(value, recordPayment ? undefined : moveId || undefined,
      recordPayment ? {id:receipt.current,account,cents,paidOn:paymentDate} : undefined); }
    finally { setSaving(false); }
  }}>
    <label className="seller-field">Fecha real del pago
      <Input type="date" required max={today} value={paymentDate} onChange={event => setPaymentDate(event.target.value)} />
    </label>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={fromPayment} onChange={event => {setFromPayment(event.target.checked);setOverride("");}} />
      Iniciar el periodo en la fecha del pago
    </label>
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Duración del cliente</legend>
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 6, 12].map(months => {
          const expiry = expiresAfterMonths(start, months);
          return <Button key={months} type="button" size="sm" aria-pressed={value === expiry}
            className="min-w-0 px-1 text-xs" variant={value === expiry ? "default" : "outline"}
            onClick={() => {setMonths(months);setOverride("");}}>{months === 12 ? "1 año" : months === 1 ? "1 mes" : `${months} m`}</Button>;
        })}
      </div>
    </fieldset>
    <label className="seller-field">Nuevo vencimiento del cliente
      <Input required type="date" value={value} onChange={event => setOverride(event.target.value)} />
    </label>
    {providerExpiresOn && providerExpiresOn < value && <p role="status" className="rounded-lg bg-amber-100 p-2 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      El proveedor vence el {deliveryDateLabel(providerExpiresOn)}, antes del nuevo vencimiento del cliente.
    </p>}
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={recordPayment} onChange={event => {setRecordPayment(event.target.checked);setMoveId("");}} />
      Registrar ingreso nuevo
    </label>
    {recordPayment && <div className="grid gap-2 sm:grid-cols-2">
      <label className="seller-field">Importe recibido
        <Input type="number" inputMode="decimal" step="0.01" min="0.01" required value={amount} onChange={event => setAmount(event.target.value)} />
      </label>
      <label className="seller-field">Cuenta receptora
        <select className="buyer-select" required value={account} onChange={event => setAccount(event.target.value)}>
          <option value="">Selecciona una cuenta</option>
          {accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>
      {accountError && <p role="alert">No se pudieron consultar las cuentas de Finanzas.</p>}
    </div>}
    {!recordPayment && <details onToggle={event => { if (event.currentTarget.open) setShowPayments(true); }}>
      <summary className="cursor-pointer text-sm font-medium">Vincular pago recibido</summary>
      <label className="seller-field mt-2">Ingreso registrado en Finanzas
        <select className="buyer-select min-w-0 max-w-full" value={moveId} onChange={event => {const id=event.target.value;setMoveId(id);const selected=payments?.find(payment=>payment.id===id);if(selected) setPaymentDate(selected.occurred_on);}}>
          <option value="">Sin pago vinculado</option>
          {payments?.map(move => <option key={move.id} value={move.id}>
            {deliveryDateLabel(move.occurred_on)} · {money(Number(move.amount_cents) / 100)} · {move.reference}
          </option>)}
        </select>
      </label>
      <p className="mt-1 text-xs text-muted-foreground">{paymentError ? "No se pudieron consultar los ingresos." :
        !payments ? "Cargando ingresos…" : !payments.length ? "No hay ingresos manuales disponibles con referencia." :
        "Selecciona el ingreso que corresponde a esta renovación."}</p>
    </details>}
    <Button type="submit" disabled={saving || (recordPayment && (!account || cents < 1)) || !value || value <= minimum || !paymentDate || paymentDate > today}>Confirmar renovación</Button>
  </form>;
}

export function ReactivateStockForm({item,onDone}:{item:import("@/lib/stock/types").StockItem;onDone:()=>Promise<void>}) {
  const today=businessToday();
  const receipt=useRef<string | null>(null);
  const [day,setDay]=useState(today);
  const [months,setMonths]=useState(item.durationMonths || 1);
  const [cost,setCost]=useState("0");
  const [accounts,setAccounts]=useState<Awaited<ReturnType<typeof financeListAccounts>>>([]);
  const [account,setAccount]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const paid=Number(cost)>0;
  useEffect(()=>{
    if(!paid)return;
    let active=true;
    void financeListAccounts({data:{code:getSavedCode()}}).then(rows=>{
      if(active){setAccounts(rows);if(rows.length===1)setAccount(rows[0].id);}
    }).catch(()=>{if(active)setError("No se pudieron consultar las cuentas de Finanzas.");});
    return ()=>{active=false;};
  },[paid]);
  const expiry=day ? expiresAfterMonths(day,months) : "";
  return <form className="grid gap-3" onSubmit={async event=>{
    event.preventDefault();
    if(saving || !confirmed || expiry<=today || (paid&&!account))return;
    const fields=new FormData(event.currentTarget);
    const text=(key:string)=>String(fields.get(key)||"");
    receipt.current ??= crypto.randomUUID();
    setSaving(true);setError("");
    try {
      await stockAdminReactivateStored({data:{
        code:getSavedCode(),id:item.id,version:item.updatedAt,receipt:receipt.current,
        username:text("username"),password:text("password"),provider:text("provider"),day,months,
        costCents:Math.round(Number(cost)*100),account:paid?account:undefined,accessRemoved:true,
        panelUrl:text("link"),panelUsername:text("panelUser"),panelPassword:text("panelPassword"),
      }});
      await onDone();
    } catch(cause) {setError(cause instanceof Error ? cause.message : "No se pudo reactivar la cuenta.");}
    finally{setSaving(false);}
  }}>
    <label className="seller-field">Correo o usuario<Input name="username" defaultValue={item.username} required maxLength={250}/></label>
    <label className="seller-field">Contraseña<Input name="password" type="password" defaultValue={item.password} required maxLength={1000}/></label>
    <label className="seller-field">Proveedor<Input name="provider" defaultValue={item.provider} maxLength={160}/></label>
    <div className="grid grid-cols-2 gap-2">
      <label className="seller-field">Inicio del periodo<Input type="date" required value={day} max={today} onChange={event=>setDay(event.target.value)} /></label>
      <label className="seller-field">Duración (meses)
        <select className="buyer-select" value={months} onChange={event=>setMonths(Number(event.target.value))}>
          {Array.from(new Set([1,2,3,6,12,months])).sort((a,b)=>a-b).map(value=><option key={value} value={value}>{value}</option>)}
        </select>
      </label>
    </div>
    <p className="text-sm">Nuevo vencimiento del proveedor · {deliveryDateLabel(expiry) || "Sin fecha"}</p>
    <label className="seller-field">Costo de reactivación<Input type="number" inputMode="decimal" min="0" step="0.01" required value={cost} onChange={event=>setCost(event.target.value)} /></label>
    {paid && <label className="seller-field">Cuenta del gasto
      <select className="buyer-select" value={account} required onChange={event=>setAccount(event.target.value)}>
        <option value="">Selecciona una cuenta</option>
        {accounts.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label>}
    <details className="seller-disclosure">
      <summary className="text-sm font-semibold">Datos del panel</summary>
      <div className="seller-disclosure-body grid gap-2">
        <label className="seller-field">Link<Input name="link" defaultValue={item.panelUrl} maxLength={2000}/></label>
        <label className="seller-field">Usuario<Input name="panelUser" defaultValue={item.panelUsername} maxLength={250}/></label>
        <label className="seller-field">Contraseña<Input name="panelPassword" type="password" defaultValue={item.panelPassword} maxLength={1000}/></label>
      </div>
    </details>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" required checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} />
      Confirmo que está activa y que retiré cualquier acceso anterior.
    </label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button disabled={saving || !confirmed || expiry<=today || (paid&&!account)} className="min-h-11">Reactivar cuenta</Button>
  </form>;
}
