import { exportRows } from "./resource-panel";
import { FinanceAutomationPanel } from "./finance-automation-panel";
import type { Features } from "@/lib/menus/types";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cashBalance, chronologicalMoves, financeToday } from "@/lib/workspace/finance";
import { money } from "@/lib/workspace/model";
import { shopFinanceLoad, shopFinanceSave, shopStockExpenseReconcile, type ShopFinanceAction } from "@/lib/workspace/shop-finance.functions";

const formatMoney = (cents: number) => money(cents / 100);
const labels = { income: "Ingreso", expense: "Gasto", transfer: "Transferencia", receivable: "Por cobrar", payable: "Por pagar" };
type Data = Awaited<ReturnType<typeof shopFinanceLoad>>;
type View = "account" | "move" | "cut" | "debt";
const tabs: [View, string][] = [["account", "Cuentas"], ["move", "Movimientos"], ["cut", "Cortes"], ["debt", "Por cobrar y pagar"]];

export function ShopFinancePanel({ token, features }: { token: string; features: Features }) {
  const canWrite = {
    account: features.finance_accounts, move: features.finance_moves,
    cut: features.finance_manual_cuts, debt: features.finance_debts,
  };
  const [data, setData] = useState<Data>();
  const [purchaseKey, setPurchaseKey] = useState("");
  const [view, setView] = useState<View>("account");
  const [type, setType] = useState("income");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submission = useRef<{ key: string; id: string } | undefined>(undefined);
  const current = ({ account: "Agregar cuenta", move: "Registrar movimiento", cut: "Guardar corte", debt: "Agregar pendiente" } as const)[view];
  const today = financeToday();

  async function load() {
    setError("");
    try {
      setData(await shopFinanceLoad({ data: { token } }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron consultar las finanzas.");
    }
  }
  useEffect(() => { void load(); }, [token]);

  async function save(action: ShopFinanceAction) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await shopFinanceSave({ data: { token, action } });
      submission.current = undefined;
      await load();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const get = (name: string) => String(fields.get(name) ?? "");
    const cents = (name: string) => Math.round(Number(get(name)) * 100);
    const key = JSON.stringify([view, ...fields.entries()]);
    if (submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() };
    const { id } = submission.current;
    const actions: Record<View, () => ShopFinanceAction> = {
      account: () => ({ kind: "account", id, name: get("name"), opening: cents("amount") }),
      move: () => ({ kind: "move", id, type: get("type") as "income" | "expense" | "transfer", account: get("account"),
        destination: get("destination") || null, amount: cents("amount"), day: get("date"),
        category: get("category"), note: get("note"), reference: get("reference") }),
      cut: () => ({ kind: "cut", id, account: get("account"), day: get("date"), counted: cents("amount") }),
      debt: () => ({ kind: "debt", id, type: get("type") as "receivable" | "payable", name: get("name"),
        amount: cents("amount"), due: get("date") || null, note: get("note") }),
    };
    if (await save(actions[view]())) form.reset();
  }

  const accountName = (id: string) => data?.accounts.find(account => account.id === id)?.name ?? "Cuenta";
  const selectedAccount = (name: string, label: string) => (
    <label className="seller-field">
      <span>{label}</span>
      <select name={name} className="buyer-select" required defaultValue="">
        <option value="" disabled>Seleccionar cuenta</option>
        {data?.accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
    </label>
  );

  const purchase = data?.stockExpenses.find(item => item.key === purchaseKey);

  async function reconcilePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!purchase || busy || !window.confirm("¿Confirmas que este pago salió de la cuenta seleccionada? Una referencia ya registrada se vinculará si coincide.")) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await shopStockExpenseReconcile({ data: {
        token, stockId: purchase.key.slice("stock-cost:".length), expected: purchase.amount,
        account: String(form.get("paymentAccount")), paidOn: String(form.get("paidOn")),
        reference: String(form.get("paymentReference")),
      } });
      setPurchaseKey("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo confirmar el egreso.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border bg-card p-4" aria-label="Finanzas de la tienda">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Finanzas de la tienda</h2>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={busy}>Actualizar</Button>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p role="status" className="text-sm">Consultando finanzas…</p>}
      {data && <>
        <nav className="flex flex-wrap gap-2" aria-label="Secciones de finanzas">
          {tabs.map(([key, label]) => (
            <Button key={key} size="sm" type="button" variant={key === view ? "default" : "outline"}
              aria-pressed={key === view} disabled={busy} onClick={() => { setView(key); setType("income"); }}>{label}</Button>
          ))}
        </nav>
        {view === "account" && <ul className="divide-y text-sm">
          {data.accounts.map(account => <li key={account.id} className="flex justify-between py-2">
            <span>{account.name}</span><strong>{formatMoney(cashBalance(account, data.moves, today))}</strong>
          </li>)}
        </ul>}
        {view === "move" && features.finance_reconcile_stock && data.stockExpenses.length > 0 && (
          <details className="seller-disclosure">
            <summary className="text-sm font-semibold">Compras de Stock por conciliar · {data.stockExpenses.length}</summary>
            <form className="seller-disclosure-body space-y-3" onSubmit={reconcilePurchase}>
              <label className="seller-field">
                <span>Compra de inventario</span>
                <select required className="buyer-select" value={purchaseKey} onChange={event => setPurchaseKey(event.target.value)}>
                  <option value="">Seleccionar compra</option>
                  {data.stockExpenses.map(item => <option value={item.key} key={item.key}>
                    {item.title} · {item.date} · {formatMoney(item.amount)} · {item.key.slice(-6)}
                  </option>)}
                </select>
              </label>
              {purchase && <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {selectedAccount("paymentAccount", "Cuenta del pago")}
                  <label className="seller-field">Fecha real de pago<Input type="date" name="paidOn" max={today} defaultValue={today} required /></label>
                </div>
                <label className="seller-field">Referencia del pago<Input required name="paymentReference" minLength={3} maxLength={200} /></label>
                <Button type="submit" disabled={busy || !data.accounts.length}>Confirmar egreso · {formatMoney(purchase.amount)}</Button>
              </>}
            </form>
          </details>
        )}
        {view === "move" && <ul className="divide-y text-sm">
          {chronologicalMoves(data.moves).reverse().map(move => <li key={move.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <strong>{labels[move.kind]} · {move.category}</strong>
              <p>{move.occurred_on} · {accountName(move.account_id)}{move.to_account_id ? " → " + accountName(move.to_account_id) : ""} · {formatMoney(Number(move.amount_cents))}</p>
              {move.note && <p>{move.note}</p>}
              {move.reference && <p>{move.reference}</p>}
            </div>
            {move.voided_at ? <span>Anulado</span> : features.finance_void && <Button variant="ghost" size="sm" type="button" disabled={busy}
              onClick={() => { if (window.confirm("¿Anular este movimiento? Se conservará en el historial.")) void save({ kind: "void", id: move.id }); }}>Anular</Button>}
          </li>)}
        </ul>}
        {view === "cut" && <FinanceAutomationPanel credential={token} portal="shop" />}
        {view === "cut" && <ul className="divide-y text-sm">
          <li className="py-2"><Button size="sm" variant="outline" disabled={!data.cuts.length} onClick={() => exportRows(data.cuts.map(cut => ({
            Cuenta: data.accounts.find(account => account.id === cut.account_id)?.name, Fecha: cut.cut_on,
            Esperado: Number(cut.expected_cents) / 100, Contado: Number(cut.counted_cents) / 100,
          })), "martgor-cortes-manuales")}>Descargar cortes manuales</Button></li>
          {data.cuts.map(cut => <li key={cut.id} className="py-2">
            <strong>{cut.cut_on} · {accountName(cut.account_id)}</strong>
            <p>Esperado {formatMoney(Number(cut.expected_cents))} · Contado {formatMoney(Number(cut.counted_cents))} · Diferencia {formatMoney(cut.counted_cents - cut.expected_cents)}</p>
          </li>)}
        </ul>}
        {view === "debt" && <ul className="divide-y text-sm">
          {data.debts.map(debt => <li key={debt.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div><strong>{labels[debt.kind]} · {debt.name}</strong><p>{formatMoney(Number(debt.amount_cents))}{debt.due_on && " · Vence " + debt.due_on}</p>{debt.note && <p>{debt.note}</p>}</div>
            {debt.settled_at ? <span>Liquidado</span> : features.finance_debts && <Button variant="outline" size="sm" type="button" disabled={busy}
              onClick={() => { if (window.confirm("¿Marcar este pendiente como liquidado?")) void save({ kind: "settle", id: debt.id }); }}>Marcar liquidado</Button>}
          </li>)}
        </ul>}
        {canWrite[view] && ((view === "cut" || view === "move") && data.accounts.length === 0 ? <p className="text-sm">Agrega una cuenta para continuar.</p> : (
          <form key={view} className="grid gap-2 border-t pt-3 sm:grid-cols-2" onSubmit={submit}>
            {(view === "account" || view === "debt") && <label className="seller-field"><span>Nombre</span><Input name="name" required maxLength={view === "account" ? 80 : 150}/></label>}
            {view === "move" && <label className="seller-field"><span>Tipo de movimiento</span><select name="type" className="buyer-select" value={type} onChange={event => setType(event.target.value)}>
              <option value="income">Ingreso</option><option value="expense">Gasto</option><option value="transfer">Transferencia</option>
            </select></label>}
            {view === "debt" && <label className="seller-field"><span>Tipo de pendiente</span><select name="type" className="buyer-select">
              <option value="receivable">Por cobrar</option><option value="payable">Por pagar</option>
            </select></label>}
            {(view === "move" || view === "cut") && selectedAccount("account", view === "move" && type === "transfer" ? "Cuenta de origen" : "Cuenta")}
            {view === "move" && type === "transfer" && selectedAccount("destination", "Cuenta de destino")}
            {view !== "account" && <label className="seller-field"><span>{view === "debt" ? "Vencimiento" : "Fecha"}</span>
              <Input name="date" type="date" required={view !== "debt"} max={view === "debt" ? undefined : today} defaultValue={view === "debt" ? undefined : today}/>
            </label>}
            <label className="seller-field"><span>{view === "account" ? "Saldo de apertura (MXN)" : view === "cut" ? "Importe contado (MXN)" : "Importe (MXN)"}</span>
              <Input name="amount" type="number" step="0.01" required
                min={view === "move" || view === "debt" ? 0.01 : -1_000_000} max={1_000_000} defaultValue={view === "account" ? 0 : undefined}/>
            </label>
            {view === "move" && <>
              <label className="seller-field"><span>Categoría</span><Input name="category" required maxLength={100}/></label>
              <label className="seller-field"><span>Referencia</span><Input name="reference" maxLength={200}/></label>
            </>}
            {(view === "move" || view === "debt") && <label className="seller-field"><span>Nota</span><Input name="note" maxLength={400}/></label>}
            <Button className="self-end" type="submit" disabled={busy}>{current}</Button>
          </form>
        ))}
      </>}
    </section>
  );
}
