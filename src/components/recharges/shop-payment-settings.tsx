import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { shopPaymentLoad, shopPaymentSave } from "@/lib/recharges/shop-payment.functions";
import type { BankTransferDetails } from "@/lib/recharges/settings";

const blank = { bank: "", holder: "", account: "", note: "" };

export function ShopPaymentSettings({ token }: { token: string }) {
  const [saved, setSaved] = useState<BankTransferDetails | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setLoaded(false);
    setError("");
    shopPaymentLoad({ data: { token } }).then(details => {
      if (!active) return;
      setSaved(details);
      setLoaded(true);
    }).catch(() => {
      if (active) setError("No se pudieron cargar los datos de transferencia.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token]);

  async function save(details: BankTransferDetails | null) {
    setBusy(true);
    setError("");
    try {
      setSaved(await shopPaymentSave({ data: { token, details } }));
      toast.success(details ? "Datos de transferencia guardados" : "Transferencia ocultada");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los datos.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save({
      bank: String(form.get("bank")), holder: String(form.get("holder")),
      account: String(form.get("account")).trim(), note: String(form.get("note")),
    });
  }

  const fields = saved ?? blank;
  return (
    <details className="seller-disclosure">
      <summary className="text-sm font-semibold">Métodos de pago</summary>
      <div className="seller-disclosure-body space-y-3">
        <p className="text-sm text-muted-foreground">Publica una cuenta receptora para que tus clientes puedan solicitar abonos por transferencia. Cada pago se verifica manualmente.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {loaded && <form key={JSON.stringify(fields)} className="space-y-3" onSubmit={submit}>
          <label className="seller-field">Banco<Input name="bank" maxLength={100} required defaultValue={fields.bank} /></label>
          <label className="seller-field">Titular<Input name="holder" maxLength={150} required defaultValue={fields.holder} /></label>
          <label className="seller-field">Cuenta o CLABE<Input name="account" inputMode="numeric" pattern="[0-9]{10,18}" maxLength={18} required defaultValue={fields.account} /></label>
          <label className="seller-field">Instrucciones<Textarea name="note" maxLength={1000} defaultValue={fields.note} /></label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy}>Guardar datos</Button>
            {saved && <Button type="button" variant="outline" disabled={busy} onClick={() => void save(null)}>Ocultar transferencia</Button>}
          </div>
        </form>}
      </div>
    </details>
  );
}
