import { StockPlatformMark } from "./stock-platform-mark";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { money } from "@/lib/workspace/model";

export type PackageDeliverySummaryProps = {
  client?: string; amount?: number; expiry?: string | null; deliveredOn?: string | null;
  countdown: string; tone: string;
};

// The same original DeliveryCard summary structure and typography.
// Do not change the individual delivery cards or their shared stylesheet.
export function PackageDeliverySummary({ title, client, amount, expiry, deliveredOn, countdown, tone }: PackageDeliverySummaryProps & { title: string }) {
  return <summary>
    <span className="flex min-w-0 items-center gap-2">
      <StockPlatformMark name={title} />
      <span className="delivery-reference-main">
        <strong className="delivery-reference-title" title={title}>{title}</strong>
        <span className="delivery-reference-client">{client || "Sin cliente"}</span>
        <span className={deliveredOn ? "delivery-summary-expiry" : undefined}>
          {expiry ? `Vence: ${deliveryDateLabel(expiry)}` : deliveredOn ? `Entrega: ${deliveryDateLabel(deliveredOn)}` : "Sin fecha de vencimiento"}
        </span>
      </span>
    </span>
    <span className="delivery-reference-meta">
      {amount != null && <strong>{money(amount)}</strong>}
      <span className={`delivery-reference-count ${tone}`}>{countdown}</span>
    </span>
  </summary>;
}
