const DEFAULT_CYBERDOCS_STALE_AFTER_MS = 72 * 60 * 60 * 1000;

export type CyberDocsEventHealth = "recent" | "stale" | "unknown";

/** A quiet inbox is not proof of a broken webhook; this only flags missing recent traffic. */
export function cyberDocsEventHealth(
  lastEventAt: string | null | undefined,
  now = Date.now(),
  staleAfterMs = DEFAULT_CYBERDOCS_STALE_AFTER_MS,
): CyberDocsEventHealth {
  if (!lastEventAt) return "unknown";
  const timestamp = Date.parse(lastEventAt);
  if (!Number.isFinite(timestamp) || timestamp > now + 5 * 60 * 1000) return "unknown";
  return now - timestamp >= staleAfterMs ? "stale" : "recent";
}

/** Telegram Bot API reports last_error_date as Unix seconds. */
export function telegramWebhookErrorTimestamp(value: unknown): string | null {
  const seconds = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
