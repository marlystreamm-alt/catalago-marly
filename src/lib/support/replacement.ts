import { deliveryDateLabel } from "../stock/delivery-sort.ts";
import { daysRemaining } from "../stock/traffic-light.ts";

export type ReplacementChoice = { id: string; label: string; version: string };

// The server checks eligibility and returns soonest sufficient coverage first.
// An explicit selection must never silently fall back to another stock unit.
export function replacementChoice(options: ReplacementChoice[] | null, selected: string) {
  return selected ? options?.find((item) => item.id === selected) : options?.[0];
}

export function replacementLabel(label: string) {
  return label.replace(/Cubre hasta (\d{4}-\d{2}-\d{2})/, (_, day) =>
    "Cubre hasta el " + deliveryDateLabel(day));
}

export function remainingService(expiry: string | null, today: string) {
  const days = daysRemaining(expiry, today);
  if (days === null) return "Sin fecha de vencimiento";
  if (days < 0) return "La entrega original ya venció";
  if (!days) return "Vence hoy";
  return days === 1 ? "Queda 1 día" : "Quedan " + days + " días";
}

export function replacementText(message: string, expiry?: string | null) {
  const date = deliveryDateLabel(expiry);
  return ["Te comparto tu reemplazo sin costo adicional.", message,
    date && "Se conserva tu vigencia hasta el " + date + "."].filter(Boolean).join("\n\n");
}
