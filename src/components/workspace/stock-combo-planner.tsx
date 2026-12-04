import { useEffect, useRef, useState } from "react";
import { comboAssign, comboStockLoad } from "@/lib/stock/combo.functions";
import { getSavedCode } from "@/lib/notify/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copyText } from "@/lib/browser/clipboard";
import { money, type OpsRecord } from "@/lib/workspace/model";
import { toast } from "sonner";
import { HistoricalStockPackage } from "./historical-stock-package";

type Row = Awaited<ReturnType<typeof comboStockLoad>>[number];
type Selection = { price: number; gift: boolean };

export function StockComboPlanner({ records = [], onDelivered }: {
  records?: OpsRecord[];
  onDelivered?: () => void;
}) {
  const [filter, setFilter] = useState<"mixed" | "profile" | "complete">("mixed");
  const [rows, setRows] = useState<Row[]>([]);
  const [selection, setSelection] = useState<Record<string, Selection>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [client, setClient] = useState("");
  const [title, setTitle] = useState("");
  const [protect, setProtect] = useState(true);
  const [result, setResult] = useState<{ text: string; url: string } | null>(null);
  const request = useRef<{ key: string; id: string } | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const current = await comboStockLoad({ data: { code: getSavedCode(), kind: "mixed" } });
      setRows(current);
      const available = new Set(current.map(row => row.id));
      setSelection(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => available.has(id))));
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo consultar el inventario");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);
  const chosen = rows.filter(row => Object.hasOwn(selection, row.id));
  const visible = rows.filter(row => filter === "mixed" || filter === row.stockKind || Object.hasOwn(selection, row.id));
  const total = chosen.reduce((sum, row) => sum + Math.round(selection[row.id].price * 100), 0) / 100;
  const clients = records.filter(row => row.module === "clients" && row.status === "active" &&
    (!row.data.shopId || row.data.shopId === "main"));

  function toggle(row: Row, include: boolean) {
    setSelection(previous => {
      const next = { ...previous };
      if (include) next[row.id] = { price: row.price, gift: false };
      else delete next[row.id];
      return next;
    });
  }

  async function assign() {
    if (busy || loading || chosen.length < 2 || chosen.length > 20) return;
    if (!confirm(`¿Asignar ${chosen.length} cuentas al cliente por ${money(total)}?`)) return;
    const items = chosen.map(row => ({ id: row.id, version: row.version, ...selection[row.id] }));
    const key = JSON.stringify([client, title, protect, items.map(({ id, price, gift }) => [id, price, gift])]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const delivery = await comboAssign({ data: {
        code: getSavedCode(), requestId: request.current.id, clientId: client, title,
        kind: "mixed", protected: protect, items,
      } });
      setResult(delivery);
      request.current = null;
      setSelection({});
      await load();
      toast.success("Combo entregado");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo asignar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="seller-card space-y-4">
      <h2 className="text-lg font-bold">Armar y entregar combo</h2>
      <HistoricalStockPackage clients={clients} />
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Filtrar existencias">
        {([["mixed", "Todas"], ["profile", "Perfiles"], ["complete", "Completas"]] as const).map(([value, label]) => (
          <Button key={value} type="button" size="sm" variant={filter === value ? "default" : "outline"}
            aria-pressed={filter === value} disabled={busy} onClick={() => setFilter(value)}>{label}</Button>
        ))}
      </div>
      <Button type="button" variant="outline" onClick={() => void load()} disabled={loading || busy}>Actualizar stock</Button>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {loading ? <p>Consultando inventario…</p> : visible.length ? visible.map(row => (
        <div key={row.id} className="space-y-2 rounded-xl border p-2.5">
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={busy} checked={Object.hasOwn(selection, row.id)}
              onChange={event => toggle(row, event.target.checked)} />
            <span className="min-w-0">
              <strong className="break-words">{row.platform}</strong>
              <small className="block text-muted-foreground">{row.type} · {row.months} {row.months === 1 ? "mes" : "meses"} · #{row.id.slice(-6)}</small>
            </span>
          </label>
          {Object.hasOwn(selection, row.id) && (
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label className="seller-field w-32">
                <span>Precio en MXN</span>
                <Input type="number" min={0} max={1000000} step=".01" disabled={busy || selection[row.id].gift}
                  value={selection[row.id].price} onChange={event => {
                    const price = Number(event.target.value);
                    setSelection(previous => ({ ...previous, [row.id]: { price, gift: false } }));
                  }} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selection[row.id].gift} disabled={busy} onChange={event => {
                  const gift = event.target.checked;
                  setSelection(previous => ({ ...previous, [row.id]: { gift, price: gift ? 0 : row.price } }));
                }} />
                Obsequio
              </label>
            </div>
          )}
        </div>
      )) : <p>No hay cuentas disponibles de esta modalidad.</p>}
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void assign(); }}>
        <div className="rounded-xl bg-muted p-3"><strong>{chosen.length} cuentas · {money(total)}</strong></div>
        <label className="seller-field">
          <span>Nombre del combo</span>
          <Input value={title} onChange={event => setTitle(event.target.value)}
            minLength={2} maxLength={140} required disabled={busy} />
        </label>
        <label className="seller-field">
          <span>Cliente</span>
          <select value={client} onChange={event => setClient(event.target.value)} required disabled={busy}>
            <option value="">Seleccionar cliente</option>
            {clients.map(record => <option key={record.id} value={record.id}>{record.title}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={protect} disabled={busy} onChange={event => setProtect(event.target.checked)} />
          Entrega con documento protegido
        </label>
        <Button type="submit" disabled={busy || loading || chosen.length < 2 || chosen.length > 20 || !client || title.trim().length < 2}>
          {busy ? "Asignando…" : "Asignar combo al cliente"}
        </Button>
      </form>
      {result && <div className="space-y-2 rounded-xl border p-3">
        <strong>Entrega registrada</strong>
        <p>El cliente podrá consultar el combo en sus compras.</p>
        <Button onClick={() => void copyText(result.text)}>Copiar entrega</Button>
        {onDelivered && <Button variant="outline" onClick={onDelivered}>Ir a Entregas</Button>}
      </div>}
    </section>
  );
}
