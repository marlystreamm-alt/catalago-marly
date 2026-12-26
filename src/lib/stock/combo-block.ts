import type { StockItem } from "./types";
import type { ProtectedDeliveryPrivate } from "../deliveries/types";

export function comboBlock(unit: StockItem, gift: boolean) {
   return [
     unit.platform + " · " + unit.accountType + (gift ? " · Obsequio" : ""),
     "Usuario: " + unit.username,
     "Contraseña: " + unit.password,
     unit.profileName && "Perfil: " + unit.profileName,
     unit.profilePin && "PIN: " + unit.profilePin,
     unit.panelUrl && "Link del panel: " + unit.panelUrl,
     unit.panelUsername && "Usuario del panel: " + unit.panelUsername,
     unit.panelPassword && "Contraseña del panel: " + unit.panelPassword,
   ].filter(Boolean).join("\n");
}

// Match the complete original blocks, never a position, email or platform alone.
export function removeComboMember(d: ProtectedDeliveryPrivate, units: StockItem[], id: string) {
  const fail = (): never => { throw Error("No se pudo identificar la entrega individual."); };
  if (!d.history.some(h => h.kind === "created" && h.detail === "Combo desde inventario") ||
      d.businessId || d.scopeModule || d.images.length || d.attachment || d.username || d.password ||
      d.link || d.panelUsername || d.panelPassword || d.platformMessage || d.passwordMessage || d.pendingSetup || d.status !== "active" ||
      !d.token || !d.accessPassword || units.length < 2) fail();
  const blocks = d.notes.split("\n\n");
  const matched = new Set<number>();
  let target = -1;
  if (blocks.length !== units.length) fail();
  for (const u of units) {
    if (u.businessId || u.relatedOrderId !== d.id || u.protectedDeliveryId !== d.id ||
        !d.client || u.clientName !== d.client || u.clientWhatsapp !== d.whatsapp ||
        !u.username || !u.password || [u.platform,u.accountType,u.username,u.password,u.profileName,
          u.profilePin,u.panelUrl,u.panelUsername,u.panelPassword].some(v => v && /[\r\n]/.test(v))) fail();
    const variants = [comboBlock(u,false),comboBlock(u,true)];
    const indices = blocks.flatMap((b,i) => variants.includes(b.replace(/\nVencimiento: \d{2}\/\d{2}\/\d{4}$/, "")) ? [i] : []);
    const index = indices[0]!;
    if (indices.length !== 1 || matched.has(index)) fail();
    matched.add(index);
    if (u.id === id) target = index;
  }
  if (target < 0) fail();
  const now = new Date().toISOString();
  return { ...d, notes: blocks.filter((_,i)=>i!==target).join("\n\n"), updatedAt: now,
    history: [...d.history, {at:now,kind:"edited" as const,detail:"Unidad retirada del combo"}] };
}
