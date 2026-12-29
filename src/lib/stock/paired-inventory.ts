import type { StockItem } from "./types.ts";
import { PACKAGE_TITLE } from "./registration.ts";

/** References only: never copy the password cipher or create a synthetic stock row. */
export type ConfirmedPair = { numero: number; tanda: number; disney: string; vix: string; pending: boolean };
export type PairSelection = { ids: [string, string]; number: number; clientId?: string };
export function pairedInventory(items: StockItem[], pairs: ConfirmedPair[], availableIds: ReadonlySet<string>, today: string) {
  const byId = new Map(items.filter(item => item.businessId === null).map(item => [item.id,item]));
  // Even a stale/sold relation must mask any available component until the next refresh.
  const reserved = new Set(pairs.flatMap(pair => [pair.disney,pair.vix]));
  const readyMember = (item: StockItem | undefined) => !!item && availableIds.has(item.id) &&
    item.stockKind === "complete" && !item.parentStockId && item.durationMonths === 12 &&
    (!item.providerExpiresOn || item.providerExpiresOn >= today);
  const all = pairs.map(pair => {
    const disney = byId.get(pair.disney), vix = byId.get(pair.vix);
    const cost = disney?.cost != null && vix?.cost != null ? disney.cost + vix.cost : null;
    return { pair, disney, vix, cost, ready: pair.pending && readyMember(disney) && readyMember(vix) &&
      pair.disney !== pair.vix && disney?.platform === "Disney Anual" && vix?.platform === "ViX Premium Anual" && cost === 60 };
  }).sort((a,b) => a.pair.numero-b.pair.numero);
  const pending=all.filter(row=>row.pair.pending); return { all, reserved, pending, ready: pending.filter(pair=>pair.ready).length };
}

export function pairMatchesSearch(pair: ReturnType<typeof pairedInventory>["pending"][number], needle: string) {
  return !needle || [PACKAGE_TITLE,"Disney+ Anual + ViX Anual","#"+String(pair.pair.numero).padStart(2,"0"),pair.disney?.clientName,pair.disney?.clientWhatsapp, pair.disney?.username, pair.vix?.username, pair.disney?.provider, pair.vix?.provider]
    .filter(Boolean).join(" ").toLowerCase().includes(needle.trim().toLowerCase());
}

export const isPairGift = (row: { platform: string; months: number }) =>
  row.months === 3 && /\bspotify\b/i.test(row.platform);
