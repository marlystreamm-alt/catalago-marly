import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Package, Plus, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSavedCode } from "@/lib/notify/client";
import { businessToday, expiresAfterMonths } from "@/lib/stock/duration";
import { historicalComboChoices, registerHistoricalStockPackage } from "@/lib/stock/combo.functions";
import { opsSave } from "@/lib/workspace/operations.functions";
import { phoneNumber, type OpsRecord } from "@/lib/workspace/model";

const newService = () => ({ key: crypto.randomUUID(), stockId: "", platform: "", kind: "complete" as "profile" | "complete",
  months: 1, expires: "", username: "", password: "", profileName: "", pin: "", gift: false });

export function HistoricalStockPackage({ clients, onDelivered }: { clients: OpsRecord[]; onDelivered?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [sale, setSale] = useState("");
  const [delivered, setDelivered] = useState(businessToday);
  const [clientId, setClient] = useState("");
  const [added, setAdded] = useState<OpsRecord[]>([]);
  const [addingClient, setAddingClient] = useState(false);
  const [services, setServices] = useState(() => [newService()]);
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof historicalComboChoices>>>([]);
  const [choiceError, setChoiceError] = useState("");
  const request = useRef<{ key: string; id: string } | null>(null);
  const allClients = [...new Map([...clients, ...added].map(client => [client.id, client])).values()];
  useEffect(() => {
    let current = true;
    setChoiceError("");
    void historicalComboChoices({ data: { code: getSavedCode(), clientId: clientId || undefined } })
      .then(rows => { if (current) setChoices(rows); })
      .catch(() => { if (current) setChoiceError("No se pudieron cargar las cuentas existentes."); });
    return () => { current = false; };
  }, [clientId]);

  async function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const client = await opsSave({ data: {
        code: getSavedCode(), module: "clients", status: "active", title: String(fields.get("name") || ""),
        payload: { whatsapp: String(fields.get("phone") || ""), email: String(fields.get("email") || "") },
      } });
      setAdded(previous => [...previous, client]);
      selectClient(client.id);
      setAddingClient(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo guardar el cliente."); }
    finally { setBusy(false); }
  }

  function selectClient(id: string) {
    setClient(id);
    setChoices([]);
    setServices(previous => previous.map(service => {
      const existing = choices.find(choice => choice.id === service.stockId);
      return existing?.existing ? { ...service, stockId: "" } : service;
    }));
  }

  function update(index: number, patch: Partial<ReturnType<typeof newService>>) {
    setServices(previous => previous.map((row, i) => i === index ? { ...row, ...patch } : row));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || addingClient || services.length < 2) return;
    const items = services.map(({ key: _key, stockId, expires, ...service }) => ({
      ...service, stockId: stockId || undefined,
      expires: expires || expiresAfterMonths(delivered, service.months),
    }));
    const amount = Math.round(Number(sale) * 100);
    const key = JSON.stringify([clientId, name, amount, delivered, items]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setMessage("");
    try {
      await registerHistoricalStockPackage({ data: { code: getSavedCode(), requestId: request.current.id, clientId, title: name, delivered, sale: amount, items } });
      setMessage("Paquete registrado en Entregas.");
      onDelivered?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo registrar el paquete.");
    } finally { setBusy(false); }
  }

  return <section className="ma2-historical-package grid gap-2.5 rounded-xl border bg-card p-2.5">
    <h3 className="text-base font-bold">Registrar paquete ya entregado</h3>
    <form id="historical-package" className="grid gap-2.5" autoComplete="off" onSubmit={submit}>
      <Input className="rounded-full" aria-label="Nombre del paquete" placeholder="Nombre del paquete" required minLength={2} maxLength={140} value={name} onChange={event => setName(event.target.value)} />
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,3fr)] items-center gap-2">
        <select className="rounded-full" required aria-label="Seleccionar cliente" value={clientId} onChange={event => selectClient(event.target.value)}>
          <option value="">Seleccionar cliente</option>
          {allClients.map(client => <option key={client.id} value={client.id}>{client.title} · {phoneNumber(client.data.whatsapp || "").slice(-10)}</option>)}
        </select>
        <Button className="h-auto min-h-11 flex-col gap-0.5 whitespace-normal px-1.5 py-1 text-center text-xs leading-tight" type="button" variant="secondary" aria-expanded={addingClient} onClick={() => setAddingClient(value => !value)}>
          <UserPlus className="size-4 text-primary" />Agregar cliente
        </Button>
      </div>
      {addingClient && <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary p-2">
        <Input form="historical-client" name="name" aria-label="Nombre completo" placeholder="Nombre completo" required maxLength={160} />
        <Input form="historical-client" name="phone" aria-label="WhatsApp" placeholder="WhatsApp" required type="tel" maxLength={25} />
        <Input form="historical-client" name="email" aria-label="Correo electrónico" placeholder="Correo electrónico" type="email" />
        <Button form="historical-client" disabled={busy}>Guardar cliente</Button>
      </div>}
      <div className="grid grid-cols-2 gap-2 border-b pb-2">
        <label className="grid min-w-0 gap-1 text-xs">Precio total<Input className="min-w-0 rounded-full" type="number" min="0" max="1000000" step="0.01" placeholder="$0.00" required value={sale} onChange={event => setSale(event.target.value)} /></label>
        <label className="grid min-w-0 gap-1 text-xs">Fecha de entrega<Input className="min-w-0 rounded-full px-2" type="date" required max={businessToday()} value={delivered} onChange={event => setDelivered(event.target.value)} /></label>
      </div>
      {services.map((row, index) => {
        const selected = choices.find(choice => choice.id === row.stockId);
        return <details key={row.key} className="group rounded-xl bg-secondary">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-2.5 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <Package className="size-4 shrink-0 text-primary" /><span className="min-w-0 flex-1">{row.platform || "Plataforma " + (index + 1)}{row.gift ? " 🎁" : ""}</span><ChevronDown className="size-4 shrink-0 group-open:rotate-180" />
          </summary>
          <div className="grid grid-cols-2 gap-2 px-2.5 pb-2.5 text-xs">
            <details className="group/reuse col-span-2 min-w-0">
              <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 font-medium text-primary [&::-webkit-details-marker]:hidden">
                <ChevronDown className="size-3.5 shrink-0 group-open/reuse:rotate-180" aria-hidden="true" />
                {row.stockId ? "Cuenta existente" : "Reutilizar cuenta existente"}
              </summary>
              <select aria-label="Cuenta existente" value={row.stockId} onChange={event => {
                const choice = choices.find(candidate => candidate.id === event.target.value);
                update(index, choice ? { stockId: choice.id, platform: choice.platform, kind: choice.kind,
                  months: choice.months, expires: choice.expires || "", username: choice.username, profileName: choice.profileName, password: "", pin: "" }
                  : { stockId: "" });
              }}>
                <option value="">Capturar cuenta</option>
                {choices.filter(choice => choice.id === row.stockId || !services.some(service => service.stockId === choice.id))
                  .map(choice => <option key={choice.id} value={choice.id}>{choice.platform} · {choice.profileName || choice.username} · {choice.existing ? "Ya entregada" : "Disponible"}</option>)}
              </select>
              {choiceError && <p role="status" className="mt-1">{choiceError}</p>}
            </details>
            <label className="grid min-w-0 gap-1">Plataforma<Input value={row.platform} onChange={event => update(index, { platform: event.target.value })} readOnly={Boolean(row.stockId)} maxLength={100} /></label>
            <label className="grid min-w-0 gap-1">Tipo de servicio<select className="ma2-historical-service-kind" value={row.kind} disabled={Boolean(row.stockId)} onChange={event => update(index, { kind: event.target.value === "profile" ? "profile" : "complete" })}>
              <option value="complete">Completa</option><option value="profile">Perfil</option>
            </select></label>
            {!row.stockId && <>
              <label className="grid min-w-0 gap-1">Correo o usuario<Input value={row.username} onChange={event => update(index, { username: event.target.value })} maxLength={250} /></label>
              <label className="grid min-w-0 gap-1">Contraseña<Input type="password" autoComplete="new-password" value={row.password} onChange={event => update(index, { password: event.target.value })} maxLength={1000} /></label>
              {row.kind === "profile" && <>
                <label className="grid min-w-0 gap-1">Perfil<Input value={row.profileName} onChange={event => update(index, { profileName: event.target.value })} maxLength={100} /></label>
                <label className="grid min-w-0 gap-1">PIN<Input value={row.pin} onChange={event => update(index, { pin: event.target.value })} maxLength={20} /></label>
              </>}
            </>}
            <label className="grid min-w-0 gap-1">Duración (meses)<Input type="number" min="1" max="36" value={row.months} readOnly={selected?.existing} onChange={event => update(index, { months: Number(event.target.value), expires: "" })} /></label>
            <label className="grid min-w-0 gap-1">Vencimiento<Input className="min-w-0 px-2" type="date" min={delivered} value={row.expires || (delivered && row.months > 0 ? expiresAfterMonths(delivered, row.months) : "")} readOnly={selected?.existing} onChange={event => update(index, { expires: event.target.value })} /></label>
            <label className="flex min-w-0 items-center gap-1.5"><input type="checkbox" checked={row.gift} onChange={event => update(index, { gift: event.target.checked })} />🎁 Obsequio</label>
            {services.length > 1 && <Button type="button" variant="ghost" size="sm" className="justify-self-end px-1.5" onClick={() => setServices(previous => previous.filter(service => service.key !== row.key))}><X className="size-4" />Quitar</Button>}
          </div>
        </details>;
      })}
      <Button variant="secondary" type="button" disabled={services.length >= 20 || busy} onClick={() => setServices(previous => [...previous, newService()])}><Plus className="size-4 text-primary" />Agregar plataforma</Button>
      <Button disabled={busy || addingClient || services.length < 2}>{busy && !addingClient ? "Registrando…" : "Registrar paquete"}</Button>
    </form>
    {addingClient && <form id="historical-client" onSubmit={saveClient} />}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
