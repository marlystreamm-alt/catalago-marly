import test from "node:test";
import assert from "node:assert/strict";
import { extractVoiceMonkeyQuotaUntil } from "../src/lib/notify/quota.ts";

test("pauses Voice Monkey through a future monthly quota reset", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z");
  const details = [
    'Routine Trigger falló [429]: {"error":"MONTHLY_QUOTA_EXCEEDED","periodEnd":"2026-12-15T00:00:00.000Z"}',
    'Routine Trigger falló [429]: {"error":"MONTHLY_QUOTA_EXCEEDED","periodEnd":"2026-11-15T00:00:00.000Z"}',
  ];
  assert.equal(extractVoiceMonkeyQuotaUntil(details, now), "2026-12-15T00:00:00.000Z");
});

test("ignores expired throttling windows and unrelated errors", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z");
  const details = [
    'Routine Trigger falló [429]: {"error":"THROTTLED","lockoutUntil":"2026-10-15T00:00:00.000Z"}',
    'Routine Trigger falló [400]: {"error":"INVALID_DEVICE","periodEnd":"2026-12-15T00:00:00.000Z"}',
  ];
  assert.equal(extractVoiceMonkeyQuotaUntil(details, now), null);
});

test("uses the latest future reset window when multiple quota errors exist", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z");
  const details = [
    '{"error":"MONTHLY_QUOTA_EXCEEDED","periodEnd":"2026-12-10T00:00:00.000Z"}',
    '{"error":"MONTHLY_QUOTA_EXCEEDED","periodEnd":"2026-12-15T00:00:00.000Z"}',
  ];
  assert.equal(extractVoiceMonkeyQuotaUntil(details, now), "2026-12-15T00:00:00.000Z");
});
