import { useState } from "react";
import { Button } from "@/components/ui/button";
import { customerOwnerPurchases } from "@/lib/customer/manage.functions";
import { money } from "@/lib/workspace/model";

const purchaseDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "America/Monterrey" });

export function OwnerPurchases({ ownerToken }: { ownerToken: string }) {
  const [orders, setOrders] = useState<Awaited<ReturnType<typeof customerOwnerPurchases>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setBusy(true);
    setError("");
    try {
      setOrders(await customerOwnerPurchases({ data: { ownerToken } }));
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudieron cargar las compras.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-3xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Compras en línea</h2>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load()}>
          {busy ? "Cargando…" : orders ? "Actualizar" : "Ver compras"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {orders?.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay compras en línea.</p>}
      {!!orders?.length && (
        <ul className="divide-y text-sm">
          {orders.map(order => (
            <li key={order.id} className="flex justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="break-words font-medium">{order.title}</p>
                <p className="text-xs text-muted-foreground">{purchaseDate.format(new Date(order.created_at))}</p>
              </div>
              <span className="shrink-0 font-medium">{money(order.amount_cents / 100)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
