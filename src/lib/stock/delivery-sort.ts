const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Monterrey", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

/** Date-only records retain their recorded day; known timestamps break ties on that day. */
export function deliveryDateKey(date?: string | null, time?: string): string {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const local = time && Number.isFinite(Date.parse(time)) ? clock.format(new Date(time)) : "";
    return local.startsWith(date) ? local : `${date} 00:00:00`;
  }
  if (date && Number.isFinite(Date.parse(date))) return clock.format(new Date(date));
  return "9999-99-99";
}

export function deliveryDateLabel(date: string | null | undefined) {
  const key = deliveryDateKey(date);
  return key === "9999-99-99" ? "" : key.slice(0, 10).split("-").reverse().join("/");
}

export const newestDeliveryFirst = "newest" as const;

export function compareDeliveries(
  a: { id: string; date: string },
  b: { id: string; date: string },
  order: "oldest" | "newest" = newestDeliveryFirst,
) {
  const missingDate = Number(a.date.startsWith("9999")) - Number(b.date.startsWith("9999"));
  return missingDate || (order === "oldest" ? 1 : -1) * a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}
