import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSavedCode } from "@/lib/notify/client";
import { registerHistoricalStockPackage } from "@/lib/stock/combo.functions";
import { phoneNumber, type OpsRecord } from "@/lib/workspace/model";

export function HistoricalStockPackage({ clients }: { clients: OpsRecord[] }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return <details className="seller-card space-y-3">
    <summary className="font-semibold">Registrar paquete ya entregado</summary>
    <form className="space-y-3" autoComplete="off" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const form = event.currentTarget;
      const fields = new FormData(form);
      const value = (name: string) => String(fields.get(name) ?? "");
      setBusy(true);
      setMessage("");
      try {
        await registerHistoricalStockPackage({ data: {
          code: getSavedCode(), clientId: value("client"), bought: value("bought"),
          delivered: value("delivered"), expires: value("expires"),
          cost: Math.round(Number(value("cost")) * 100), sale: Math.round(Number(value("sale")) * 100),
          items: [1, 2].map(n => ({
            platform: value("platform" + n), username: value("username" + n), password: value("password" + n),
          })),
        } });
        form.reset();
        setMessage("Paquete histórico registrado.");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "No se pudo registrar el paquete.");
      } finally { setBusy(false); }
    }}>
      <label className="seller-field">Cliente existente<select name="client" required>
        <option value="">Seleccionar cliente</option>
        {clients.map(client => <option key={client.id} value={client.id}>
          {client.title} · {phoneNumber(client.data.whatsapp || "").slice(-10)}
        </option>)}
      </select></label>
      {[1, 2].map(n => <fieldset className="grid gap-2 rounded-lg border p-3" key={n}>
        <legend>Cuenta completa {n}</legend>
        <label className="seller-field">Plataforma y plan {n}<Input name={"platform" + n} required maxLength={100} /></label>
        <label className="seller-field">Correo de la cuenta {n}<Input name={"username" + n} required type="email" /></label>
        <label className="seller-field">Contraseña de la cuenta {n}<Input name={"password" + n} required type="password" autoComplete="new-password" /></label>
      </fieldset>)}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="seller-field">Fecha de compra<Input required name="bought" type="date" /></label>
        <label className="seller-field">Fecha de entrega<Input required name="delivered" type="date" /></label>
        <label className="seller-field">Vencimiento<Input required name="expires" type="date" /></label>
      </div>
      <label className="seller-field">Costo total MXN<Input name="cost" required type="number" min="0" step="0.01" /></label>
      <label className="seller-field">Venta total MXN<Input name="sale" required type="number" min="0" step="0.01" /></label>
      <p className="text-sm text-muted-foreground">El costo y la venta se distribuyen entre las dos cuentas. El registro no envía mensajes ni hace cargos.</p>
      <Button disabled={busy}>{busy ? "Registrando…" : "Guardar paquete histórico"}</Button>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
