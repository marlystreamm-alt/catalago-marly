export type ProfileSlot = "assigned" | "available" | "recovery" | "blocked";
type ProfileState = { status: string; renewalStatus?: string | null; supportCaseId?: string | null };

export function isStockClosure(status?: string | null) {
  return ["sin suscripcion", "baja anticipada", "no renovo"].includes(
    (status || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase(),
  );
}

export function profileSlot(unit: ProfileState, eligible: boolean): ProfileSlot {
  if (unit.renewalStatus === "Pendiente de recuperación") return "recovery";
  if (isStockClosure(unit.renewalStatus)) return "blocked";
  if (["assigned", "expiring"].includes(unit.status)) return "assigned";
  return eligible && unit.status === "available" && !unit.supportCaseId ? "available" : "blocked";
}
