export type ProfileSlot = "assigned" | "available" | "recovery" | "blocked";
type ProfileState = { status: string; renewalStatus?: string | null; supportCaseId?: string | null };

export function isStockClosure(status?: string | null) {
  return ["sin suscripcion", "baja anticipada", "no renovo"].includes(
    (status || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase(),
  );
}

export const pendingValidation = (value?: string|null) =>
  /^(no renov[oó]\s*·\s*validar cuenta|pendiente de recuperaci[oó]n)$/i.test(value?.trim() || "");

export function profileSlot(unit: ProfileState, eligible: boolean): ProfileSlot {
  if (pendingValidation(unit.renewalStatus)) return "recovery";
  if (isStockClosure(unit.renewalStatus)) return "blocked";
  if (["assigned", "expiring"].includes(unit.status)) return "assigned";
  return eligible && unit.status === "available" && !unit.supportCaseId ? "available" : "blocked";
}

/** A confirmed closure must never re-enter operational expiry queues just because its date passed. */
export function stockExpiryQueueState(unit: ProfileState, expiredByDate: boolean): "closed" | "review" | "expired" | "active" {
  if (isStockClosure(unit.renewalStatus)) return "closed";
  if (pendingValidation(unit.renewalStatus) || unit.status === "review") return "review";
  if (unit.status === "expired" || expiredByDate) return "expired";
  return "active";
}
