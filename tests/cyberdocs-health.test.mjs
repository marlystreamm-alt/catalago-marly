import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/cyberdocs/health.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { cyberDocsEventHealth, telegramWebhookErrorTimestamp } = await import(
  "data:text/javascript;base64," + Buffer.from(js).toString("base64")
);

const now = Date.parse("2026-11-30T18:50:00.000Z");

test("CyberDocs event health distinguishes recent, stale and missing events", () => {
  assert.equal(cyberDocsEventHealth("2026-11-29T18:50:00.000Z", now), "recent");
  assert.equal(cyberDocsEventHealth("2026-11-27T18:50:00.000Z", now), "stale");
  assert.equal(cyberDocsEventHealth(null, now), "unknown");
  assert.equal(cyberDocsEventHealth("not-a-date", now), "unknown");
  assert.equal(cyberDocsEventHealth("2026-11-30T19:00:00.000Z", now), "unknown");
});

test("Telegram webhook error time converts Unix seconds to ISO and rejects empty values", () => {
  const seconds = Date.parse("2026-11-30T18:50:00.000Z") / 1000;
  assert.equal(telegramWebhookErrorTimestamp(seconds), "2026-11-30T18:50:00.000Z");
  assert.equal(telegramWebhookErrorTimestamp(String(seconds)), "2026-11-30T18:50:00.000Z");
  assert.equal(telegramWebhookErrorTimestamp(0), null);
  assert.equal(telegramWebhookErrorTimestamp(""), null);
  assert.equal(telegramWebhookErrorTimestamp("invalid"), null);
});
