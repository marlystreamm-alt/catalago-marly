import { CalendarDays } from "lucide-react";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";

export function DeliveryDates({
  deliveredOn, expiresOn, deliveryLabel = "Entrega", expiryLabel = "Vencimiento",
}: {
  deliveredOn?: string | null;
  expiresOn?: string | null;
  deliveryLabel?: string;
  expiryLabel?: string;
}) {
  const delivered = deliveryDateLabel(deliveredOn);
  const expiry = deliveryDateLabel(expiresOn);
  if (!delivered && !expiry) return null;
  return (
    <dl className="grid grid-cols-2 gap-2 text-sm">
      <div className="min-w-0 rounded-lg border bg-muted/35 p-2">
        <dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3.5 shrink-0" aria-hidden="true" /> {deliveryLabel}</dt>
        <dd className="mt-0.5 break-words font-medium">{delivered || "Sin fecha"}</dd>
      </div>
      <div className="min-w-0 rounded-lg border bg-muted/35 p-2">
        <dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3.5 shrink-0" aria-hidden="true" /> {expiryLabel}</dt>
        <dd className="mt-0.5 break-words font-medium">{expiry || "Sin fecha"}</dd>
      </div>
    </dl>
  );
}
