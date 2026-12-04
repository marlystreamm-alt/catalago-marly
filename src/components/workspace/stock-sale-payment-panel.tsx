import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getSavedCode } from "@/lib/notify/client";
import { financeStockSalesLoad } from "@/lib/workspace/finance.functions";
import {
  chronologicalMoves, stockSalePaymentBalance,
  type FinanceAccount, type FinanceMove, type StockSaleForPayment,
} from "@/lib/workspace/finance";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const money = (cents: number) => currency.format(cents / 100);
type Review = { kind: "credit"; confirmed: boolean } | { kind: "payment"; moveId: string };

export function StockSalePaymentPanel({
  accounts, moves, busy, save,
}: {
  accounts: FinanceAccount[];
  moves: FinanceMove[];
  busy: boolean;
  save: (saleId: string, review: Review) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [sales, setSales] = useState<StockSaleForPayment[] | null>(null);
  const [error, setError] = useState("");
  const [saleId, setSaleId] = useState("");
  const [moveId, setMoveId] = useState("");
  useEffect(() => {
    if (!open || sales) return;
    let active = true;
    setError("");
    void financeStockSalesLoad({ data: { code: getSavedCode() } }).then(
      rows => { if (active) setSales(rows); },
      cause => { if (active) setError(cause instanceof Error ? cause.message : "No se pudieron consultar las ventas."); },
    );
    return () => { active = false; };
  }, [open, sales]);
  const sale = sales?.find(item => item.id === saleId);
  const balance = sale && stockSalePaymentBalance(sale, moves);
  const paidBySale = new Map<string, number>();
  for (const item of moves) {
    if (!item.voided_at && item.sale_payment_for)
      paidBySale.set(item.sale_payment_for, (paidBySale.get(item.sale_payment_for) || 0) + Number(item.amount_cents));
  }
  const confirmedCredit = sales?.reduce((sum, item) =>
    sum + (item.credit ? Math.max(0, item.amount - (paidBySale.get(item.id) || 0)) : 0), 0);
  const available = chronologicalMoves(balance?.available || []).reverse();
  const move = available.find(item => item.id === moveId);
  const accountName = (id: string) => accounts.find(account => account.id === id)?.name || "Cuenta registrada";

  return <details className="seller-disclosure" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="text-sm font-semibold">Ventas y cobros de Stock</summary>
    <div className="seller-disclosure-body space-y-3">
      <p className="text-xs text-muted-foreground">Entregas manuales de MA² con folio verificable. Para asociar un cobro nuevo, primero regístralo en Movimientos con su referencia.</p>
      {confirmedCredit !== undefined && <p className="text-sm">Crédito pendiente de estas ventas <b>{money(confirmedCredit)}</b></p>}
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p>
        : !sales ? <p className="text-sm" role="status">Consultando ventas…</p>
        : sales.length === 0 ? <p className="text-sm">Sin ventas disponibles para revisar.</p>
        : <label className="seller-field">
          Venta
          <select value={saleId} className="buyer-select min-w-0 max-w-full truncate"
            onChange={event => { setSaleId(event.target.value); setMoveId(""); }}>
            <option value="">Seleccionar venta</option>
            {sales.map(item => <option key={item.id} value={item.id}>
              {item.day} · {item.title} · {item.client || item.id.slice(-8)} · {money(item.amount)}
            </option>)}
          </select>
        </label>}
      {sale && balance && <>
        <p className="text-xs text-muted-foreground">Folio {sale.id}</p>
        {sale.paymentMethod && <p className="text-xs">Forma de pago indicada <strong>{sale.paymentMethod}</strong></p>}
        <dl className="grid grid-cols-3 gap-2 text-xs">
          {[["Precio de venta", sale.amount], ["Cobros vinculados", balance.paid],
            [sale.credit ? "Crédito pendiente" : "Por verificar", balance.remaining]].map(([label, amount]) =>
              <div key={label} className="rounded-lg border bg-muted/25 p-2">
                <dt>{label}</dt><dd className="font-semibold">{money(Number(amount))}</dd>
              </div>)}
        </dl>
        {balance.remaining > 0 && <Button size="sm" variant="outline" type="button" disabled={busy} onClick={async () => {
          const confirmed = !sale.credit;
          if (confirmed && !confirm("¿El cliente tiene a crédito el importe pendiente de esta venta?")) return;
          if (await save(sale.id, { kind: "credit", confirmed })) {
            setSales(previous => previous?.map(item => item.id === sale.id ? { ...item, credit: confirmed } : item) ?? null);
          }
        }}>{sale.credit ? "Quitar marca de crédito" : "Marcar pendiente como crédito"}</Button>}
        {available.length > 0 && <form className="space-y-2" onSubmit={async event => {
          event.preventDefault();
          if (!move || busy || !confirm(`¿Vincular ${money(Number(move.amount_cents))} del ${move.occurred_on}, referencia ${move.reference}, a esta venta?`)) return;
          if (await save(sale.id, { kind: "payment", moveId: move.id })) setMoveId("");
        }}>
          <label className="seller-field">
            Ingreso recibido
            <select required className="buyer-select min-w-0 max-w-full truncate" value={moveId}
              onChange={event => setMoveId(event.target.value)}>
              <option value="">Seleccionar movimiento existente</option>
              {available.map(item => <option key={item.id} value={item.id}>
                {item.occurred_on} · {accountName(item.account_id)} · {money(Number(item.amount_cents))} · {item.reference}
              </option>)}
            </select>
          </label>
          <Button size="sm" disabled={busy || !move} type="submit">Vincular cobro</Button>
        </form>}
        {balance.remaining > 0 && !available.length && <p className="text-sm">Sin ingresos disponibles con referencia para esta venta.</p>}
        {balance.payments.length > 0 && <ul className="divide-y text-xs">
          {chronologicalMoves(balance.payments).map(item => <li key={item.id} className="flex justify-between gap-2 py-2">
            <span className="min-w-0 break-words">{item.occurred_on} · {accountName(item.account_id)} · {item.reference}{item.voided_at && " · Anulado"}</span>
            <b className="shrink-0">{money(Number(item.amount_cents))}</b>
          </li>)}
        </ul>}
      </>}
    </div>
  </details>;
}
