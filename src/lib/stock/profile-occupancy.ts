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

// The dashboard and the scheduled alert both receive snake_case stock rows.
export function expiryAlertPlatforms(rows: {
  id: string; platform: string; status: string; renewal_status: string | null;
  expires_on: string | null; parent_stock_id: string | null; account_type: string;
}[], today: string) {
  const parents = new Set(rows.map(x => x.parent_stock_id));
  return rows.filter(x => x.account_type !== "split_parent" && !parents.has(x.id) &&
    ["assigned","expiring","available","expired"].includes(x.status) &&
    stockExpiryQueueState({status:x.status, renewalStatus:x.renewal_status},
      Boolean(x.expires_on && x.expires_on < today)) === "expired"
  ).map(x => x.platform.trim());
}

export function matchesExpiryFilter(unit: ProfileState, tone: string, filter: string) {
  const state = stockExpiryQueueState(unit, tone === "expired");
  if (state === "closed") return false;
  if (filter === "review") return state === "review" || state === "expired";
  return filter === "all" || (filter === "expired" ? state === "expired" : tone === filter);
}
