import { daysRemaining } from "./traffic-light.ts";
import type { StockItem } from "./types";

export function providerValidity(item: StockItem, parent?: StockItem) {
  return item.providerExpiresOn || parent?.providerExpiresOn || "";
}

export function releaseBlock(item: StockItem, today: string, linkedExpiry?: string | null) {
  if (item.familyHoldCaseId) return "La cuenta está pendiente por una falla general de perfiles.";
  if (item.status === "available") return "La unidad ya está en Stock disponible.";
  if (item.status === "client_replacement" || item.status === "provider_replacement" || item.supportCaseId) {
    return "Hay una incidencia vinculada. Resuélvela en Soporte antes de liberar la unidad.";
  }
  if (linkedExpiry && linkedExpiry >= today ||
      !["expired", "review"].includes(item.status) && (!item.expiresOn || item.expiresOn >= today)) {
    return "La asignación anterior sigue vigente o su fecha está pendiente. Revisa el vencimiento del cliente.";
  }
  return "";
}

export function isParamountProfile(item: Pick<StockItem, "platform" | "stockKind">) {
  return item.stockKind === "profile" && /^paramount/i.test(item.platform.trim());
}

export function providerValidationStatus(expiry: string, verifiedOn: string | null | undefined, today: string) {
  const days = daysRemaining(expiry, today);
  if (days === null || days > 2) return "";
  if (days < 0 && verifiedOn && verifiedOn >= expiry) return "";
  if (days === 0) return "Vence hoy";
  if (days < 0) return "Validar cuenta · fecha del proveedor vencida";
  return days === 2 ? "Vence en 2 días" : "Vence mañana";
}
