import {PackageCard} from "../catalog/package-card";
import { useEffect, useRef, useState } from "react";
import { comboAssign, comboStockLoad } from "@/lib/stock/combo.functions";
import { getSavedCode } from "@/lib/notify/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deliveryWhatsAppUrl, PACKAGE_TITLE } from "@/lib/stock/registration";
import { isPairGift, type PairSelection } from "@/lib/stock/paired-inventory";
import type { PendingCombo } from "@/components/customer/web-orders";
import { money, phoneNumber, type OpsRecord } from "@/lib/workspace/model";
import { toast } from "sonner";
import { ClientPicker, opsClient } from "./client-picker";
import { ProfileOccupancy } from "./profile-occupancy";
import { StockPlatformMark } from "./stock-platform-mark";
import { HistoricalStockPackage } from "./historical-stock-package";

type Row = Awaited<ReturnType<typeof comboStockLoad>>[number];
type Selection = { price: number; gift: boolean };

export function StockComboPlanner({ records = [], onDelivered, pendingOrder, selectedPair }: {
  records?: OpsRecord[];
  onDelivered?: () => void;
  pendingOrder?: PendingCombo;
  selectedPair?: PairSelection;
}) {
  const [mode, setMode] = useState<"deliver" | "historical">("deliver");
  const [filter, setFilter] = useState<"mixed" | "profile" | "complete">("mixed");
  const [rows, setRows] = useState<Row[]>([]);
  const [accountChoices, setAccountChoices] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<Record<string, Selection>>({});
  const [totalInput, setTotalInput] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [client, setClient] = useState(selectedPair?.clientId || "");
  const [title, setTitle] = useState(selectedPair?PACKAGE_TITLE:pendingOrder?.title.slice(0,140) || "");
  const [protect, setProtect] = useState(false);

  const decidedOrderClient = useRef<string | undefined>(undefined);
  const request = useRef<{ key: string; id: string } | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const current = await comboStockLoad({ data: { code: getSavedCode(), kind: "mixed", packageNumber:selectedPair?.number } });
      setRows(current);
      const available = new Set(current.map(row => row.id));
      setSelection(previous => {
        const next=Object.fromEntries(Object.entries(previous).filter(([id]) => available.has(id)));
        if(selectedPair&&selectedPair.ids.every(id=>available.has(id))){
          for(const id of selectedPair.ids) next[id]={price:current.find(row=>row.id===id)!.price,gift:false};
        }
        return next;
      });
      if(selectedPair&&!selectedPair.ids.every(id=>available.has(id))) setError("La pareja cambió. Regresa a Stock para elegir otro paquete.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo consultar el inventario");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);
  const chosen = rows.filter(row => Object.hasOwn(selection, row.id));
  const isLockedPair=(id:string)=>Boolean(selectedPair?.ids.includes(id));
  const pairReady=!selectedPair||(selectedPair.ids.every(id=>chosen.some(row=>row.id===id))&&
    chosen.length===3&&chosen.some(row=>isPairGift(row)&&selection[row.id].gift));

  const visible = rows.filter(r=>!isLockedPair(r.id)&&(!selectedPair||isPairGift(r))).filter(row => filter === "mixed" || filter === row.stockKind || Object.hasOwn(selection, row.id));
  const groups = new Map<string, Row[]>();
  for (const row of visible) {
    const key = JSON.stringify([row.platform, row.stockKind, row.months]);
    const group = groups.get(key) || [];
    group.push(row);
    groups.set(key, group);
  }
  const suggestedTotal = chosen.reduce((sum, row) => sum + Math.round(selection[row.id].price * 100), 0) / 100;
  const defaultTotal = pendingOrder?.total ?? suggestedTotal;
  const total = totalInput === null ? defaultTotal : Number(totalInput);
  const totalValid = (totalInput === null || totalInput.trim() !== "") && Number.isFinite(total) && total >= 0 && total <= 1000000 && Math.abs(total * 100 - Math.round(total * 100)) < 1e-6 && (total === 0 || chosen.some(row => !selection[row.id].gift));
  const clients = records.filter(row => row.module === "clients" && row.status === "active" &&
    (!row.data.shopId || row.data.shopId === "main"));

  useEffect(() => {
    if (!pendingOrder?.whatsapp || decidedOrderClient.current === pendingOrder.id) return;
    const matches = records.filter(record => record.module === "clients" && record.status === "active" &&
      (!record.data.shopId || record.data.shopId === "main") &&
      phoneNumber(record.data.whatsapp || "") === phoneNumber(pendingOrder.whatsapp));
    if (matches.length === 1) {
      decidedOrderClient.current = pendingOrder.id;
      setClient(matches[0].id);
    }
  }, [pendingOrder, records]);

  function toggle(row: Row, include: boolean) {
    setSelection(previous => {
      const next = { ...previous };
      if(include&&selectedPair&&isPairGift(row))for(const k of Object.keys(next))if(!isLockedPair(k))delete next[k];
      if (include) next[row.id] = selectedPair&&isPairGift(row)?{price:0,gift:true}:{price:row.price,gift:false};
      else if(!isLockedPair(row.id)) delete next[row.id];
      return next;
    });
  }

  async function assign() {
    if (busy || loading || chosen.length < 2 || chosen.length > 20 || !totalValid || !pairReady) return;
    if (pendingOrder && Math.round(total * 100) !== Math.round(pendingOrder.total * 100)) {
      setError("El total de las cuentas debe coincidir con el importe del pedido.");
      return;
    }
    if (!confirm(`¿Confirmar entrega de ${chosen.length} cuentas por ${money(total)}?`)) return;
    const paid = chosen.filter(row => !selection[row.id].gift);
    const cents = Math.round(total * 100);
    const weight = paid.reduce((sum, row) => sum + Math.max(0, Math.round(selection[row.id].price * 100)), 0);
    let allocated = 0;
    const prices = new Map(paid.map((row, index) => {
      const price = index === paid.length - 1 ? cents - allocated :
        Math.floor(cents * (weight ? Math.max(0, Math.round(selection[row.id].price * 100)) / weight : 1 / paid.length));
      allocated += price;
      return [row.id, price / 100] as const;
    }));
    const items = chosen.map(row => ({ id: row.id, version: row.version, gift: selection[row.id].gift, price: prices.get(row.id) || 0 }));
    const key = JSON.stringify([client, title, protect, items.map(({ id, price, gift }) => [id, price, gift])]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setError("");

    try {
      const delivery = await comboAssign({ data: {
        code: getSavedCode(), requestId: request.current.id, clientId: client, title,
        kind: "mixed", packageNumber:selectedPair?.number, protected: protect, items, pendingOrderId: pendingOrder?.id,
      } });
      const destination=deliveryWhatsAppUrl(clients.find(row=>row.id===client)?.data.whatsapp||"",delivery.text);
      request.current = null;
      setSelection({});
      setTotalInput(null);
      toast.success("Combo entregado");
      onDelivered?.();
      if(destination){window.location.assign(destination);return;}
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo asignar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-3 rounded-2xl bg-card p-3">
      <h2 className="text-lg font-bold">Combos</h2>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Combos">
        <Button className="h-auto min-h-11 whitespace-normal px-2 text-center leading-tight" aria-pressed={mode === "deliver"} variant={mode === "deliver" ? "default" : "secondary"} onClick={() => setMode("deliver")}>Entregar combo</Button>
        <Button className="h-auto min-h-11 whitespace-normal px-2 text-center leading-tight" aria-pressed={mode === "historical"} variant={mode === "historical" ? "default" : "secondary"} onClick={() => setMode("historical")}>Registrar paquete ya entregado</Button>
      </div>
      <div hidden={mode !== "historical"}>
        <HistoricalStockPackage clients={clients} onDelivered={onDelivered} />
      </div>
      <div hidden={mode !== "deliver"} className="grid gap-3">
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Filtrar existencias">
        {([["mixed", "Todas"], ["profile", "Perfiles"], ["complete", "Completas"]] as const).map(([value, label]) => (
          <Button key={value} type="button" size="sm" variant={filter === value ? "default" : "outline"}
            aria-pressed={filter === value} disabled={busy} onClick={() => setFilter(value)}>{label}</Button>
        ))}
      </div>
      <Button type="button" variant="outline" onClick={() => void load()} disabled={loading || busy}>Actualizar stock</Button>
      {pendingOrder && <p className="text-sm">Pedido de catálogo · {money(pendingOrder.total)}</p>}
      {selectedPair&&selectedPair.ids.every(id=>chosen.some(r=>r.id===id))&&<PackageCard title="Disney+ Anual + ViX Anual" number={String(selectedPair.number).padStart(2,"0")} status="Disponible"
        accounts={selectedPair.ids.map((id,i)=>{const unit=chosen.find(r=>r.id===id)!;return {platform:i?"ViX Anual":"Disney+ Anual",username:unit.email,providerExpiresOn:unit.providerExpiry}})}/>}
      {selectedPair&&<p className="rounded-lg border p-2 text-sm">{PACKAGE_TITLE} · Paquete {selectedPair.number}. Los dos accesos quedan seleccionados juntos. Agrega Spotify de 3 meses como obsequio de $0 antes de confirmar.</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {loading ? <p>Consultando inventario…</p> : groups.size ? [...groups].map(([key, group]) => {
        const first = group[0];
        const profile = first.stockKind === "profile";
        const preview = group.find(row => row.id === accountChoices[key]);
        const included = group.filter(row => Object.hasOwn(selection, row.id));
        return <div key={key} className="grid gap-2 rounded-xl border bg-card p-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <StockPlatformMark name={first.platform} kind={first.stockKind} months={first.months} />
            <strong className="min-w-0 break-words">{first.platform}</strong>
            <span className="ma2-profile-tag">{profile ? "Perfil" : "Completa"}</span>
            {!profile && <span className="text-xs text-emerald-700 dark:text-emerald-300">Disponible</span>}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <label className="grid min-w-0 gap-1 text-xs">Correo o usuario de la cuenta
              <select className="ma2-inline-select" value={preview?.id || ""} disabled={busy}
                onChange={event => setAccountChoices(previous => ({ ...previous, [key]: event.target.value }))}>
                <option value="">Seleccionar cuenta</option>
                {group.map(row => <option key={row.id} value={row.id}>
                  {[row.email, profile ? row.profileName || "Perfil #" + row.id.slice(-6) : "#" + row.id.slice(-6)].join(" · ")}
                </option>)}
              </select>
            </label>
            <Button size="sm" type="button" disabled={busy || !preview || Boolean(preview && selection[preview.id]) || chosen.length >= 20}
              onClick={() => { if (preview) toggle(preview, true); }}>Incluir</Button>
          </div>
          {profile && preview && <ProfileOccupancy slots={preview.occupancy} />}
          {included.map(row => <div key={row.id} className="grid gap-2 rounded-lg bg-secondary p-2">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className="ma2-account-address text-xs">{row.email}{row.profileName && " · " + row.profileName}</span>
              <Button size="sm" variant="ghost" type="button" disabled={busy||isLockedPair(row.id)} onClick={() => toggle(row, false)}>Quitar</Button>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selection[row.id].gift} disabled={busy||isLockedPair(row.id)||Boolean(selectedPair&&isPairGift(row))} onChange={event => {
                  const gift = event.target.checked;
                  setSelection(previous => ({ ...previous, [row.id]: { gift, price: gift ? 0 : row.price } }));
                }} />
                Obsequio
              </label>
            </div>
          </div>)}
        </div>;
      }) : <p>No hay cuentas disponibles de esta modalidad.</p>}
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void assign(); }}>
        <div className="rounded-xl bg-muted p-3"><strong>{chosen.length} cuentas seleccionadas</strong><label className="seller-field mt-2"><span>Total cobrado (MXN)</span><Input type="number" inputMode="decimal" min={0} max={1000000} step="0.01" required value={totalInput ?? String(defaultTotal)} disabled={busy} onChange={event => setTotalInput(event.target.value)}/></label></div>
        <label className="seller-field">
          <span>Nombre del combo</span>
          <Input value={title} onChange={event => setTitle(event.target.value)}
            minLength={2} maxLength={140} required disabled={busy} />
        </label>
        <ClientPicker clients={clients.map(opsClient)} value={client} disabled={busy} onChange={selected => {
          decidedOrderClient.current = pendingOrder?.id;
          setClient(selected?.id || "");
        }} />
        <details className="text-sm"><summary className="cursor-pointer">Más opciones</summary><label className="flex items-center gap-2"><input type="checkbox" checked={protect} disabled={busy} onChange={event => setProtect(event.target.checked)} /> Entrega con documento protegido</label></details>
        <Button type="submit" disabled={busy || loading || chosen.length < 2 || chosen.length > 20 || !client || title.trim().length < 2 || !totalValid || !pairReady}>
          {busy ? "Guardando…" : "Confirmar entrega"}
        </Button>
      </form>

      </div>
    </section>
  );
}
