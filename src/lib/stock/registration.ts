import type { StockItem, PackageAccess } from "./types.ts";
import { parseStockBulkLine } from "./bulk.ts";

export const PACKAGE_TITLE = "Disney + ViX Premium anual";
export const accessKey = (platform: string, username: string) =>
  [platform.trim().toLowerCase().replace(/\s+/g, " "), username.trim().toLowerCase()].join("\u0000");

export function packageCredentials(accesses: PackageAccess[]) {
  return accesses.map(a => [a.platform.trim(), "Usuario: " + a.username.trim(), "Contraseña: " + a.password,
    a.profilePin && "PIN: " + a.profilePin].filter(Boolean).join("\n")).join("\n\n");
}

export function validatePackage(accesses: PackageAccess[]) {
  if (accesses.length < 2 || accesses.length > 10) throw new Error("Captura entre 2 y 10 accesos");
  const seen = new Set<string>();
  for (const a of accesses) {
    if (!a.platform.trim() || !a.username.trim() || !a.password.trim()) throw new Error("Completa plataforma, usuario y contraseña de cada acceso");
    const key = accessKey(a.platform, a.username);
    if (seen.has(key)) throw new Error("Hay accesos duplicados en el paquete");
    seen.add(key);
  }
  if (packageCredentials(accesses).length > 1000) throw new Error("El paquete excede el tamaño permitido; divide el registro");
}

type Identity = Pick<StockItem, "id" | "businessId" | "platform" | "username" | "stockKind" | "profileName" | "packageAccesses"> & {profilePin?:string};
export function registeredKeys(item: Identity): string[] {
  if (item.packageAccesses?.length) return item.packageAccesses.map(a => accessKey(a.platform, a.username));
  if (!item.username.trim()) return [];
  const key = accessKey(item.platform, item.username);
  return item.stockKind === "profile" ? [key + "\u0000" + (item.profileName || item.profilePin || "").trim().toLowerCase()] : [key];
}

/** Duplicate check across package components and individual units, scoped to the current store. */
export function duplicateRegistration(existing: Identity[], pending: Identity) {
  const keys = new Set(registeredKeys(pending));
  return existing.some(a => a.id !== pending.id && a.businessId === pending.businessId && registeredKeys(a).some(k => keys.has(k)));
}

export function reviewBulk(text: string, stockKind: "complete" | "profile", platform: string, existing: StockItem[], businessId: string | null) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const seen: Identity[] = [];
  return lines.map((line, index) => {
    const fields = parseStockBulkLine(line, stockKind);
    const row = { ...fields, id: "draft-" + index, businessId, platform, stockKind };
    const invalid = line.split("|").length > 4 || !fields.username || (!fields.password && !/^https:\/\/aka\.ms\/\S+$/i.test(fields.username));
    const duplicate = duplicateRegistration([...existing, ...seen], row);
    seen.push(row);
    return { ...fields, line: index + 1, invalid, duplicate };
  });
}

/** Open the destination only after a committed sale. Same-tab navigation is not blocked by Safari's popup policy. */
export function deliveryWhatsAppUrl(phone: string, message: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10) digits = "52" + digits;
  if (digits.length < 11 || digits.length > 15 || !message.trim()) return "";
  return "https://wa.me/" + digits + "?text=" + encodeURIComponent(message);
}
