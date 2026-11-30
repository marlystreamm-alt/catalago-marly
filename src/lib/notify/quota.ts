export function extractVoiceMonkeyQuotaUntil(details: readonly string[], now = Date.now()): string | null {
  const dates: string[] = [];
  for (const detail of details) {
    if (!/MONTHLY_QUOTA_EXCEEDED|THROTTLED/i.test(detail)) continue;
    for (const match of detail.matchAll(/"(?:periodEnd|lockoutUntil)"\\s*:\\s*"([^"]+)"/g)) {
      const value = match[1];
      if (!value) continue;
      const timestamp = Date.parse(value);
      if (Number.isFinite(timestamp) && timestamp > now) dates.push(new Date(timestamp).toISOString());
    }
  }
  return dates.sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null;
}
