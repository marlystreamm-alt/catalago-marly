import test from "node:test";
import assert from "node:assert/strict";
import { recordBackupOutcome } from "../src/lib/backups/backup-health.server.mjs";

test("backup health records only the safe outcome", async () => {
  let recorded;
  const db = { from(table) {
    assert.equal(table, "notification_log");
    return { insert(row) { recorded = row; return { error: null }; } };
  } };
  await recordBackupOutcome(db, "failed", JSON.stringify({ stage: "snapshot", code: "unexpected_error" }));
  assert.deepEqual(recorded, {
    channel: "martgor_backup", kind: "daily_backup", attempt: 1,
    status: "failed", detail: '{"stage":"snapshot","code":"unexpected_error"}',
  });
  await assert.rejects(recordBackupOutcome({ from: () => ({ insert: () => ({ error: "failure" }) }) }, "completed", ""), /Unable to record/);
});
