import test from "node:test";
import assert from "node:assert/strict";
import { runBackupCycle } from "../src/lib/backups/backup-cycle.server.mjs";
import { BACKUP_TABLES } from "../src/lib/backups/backup-snapshot.server.mjs";

const today = new Date("2026-12-06T11:00:00.000Z");
const payload = { tables: Object.fromEntries(BACKUP_TABLES.map(name => [name, [{ example: name }]])) };

function scenario(failures = 0) {
  const rows = new Map();
  const calls = [];
  const journal = {
    attempts: async () => [...rows.values()].filter(row => row.kind === "backup_cycle"),
    claim: async (id, kind = "backup_cycle") => {
      if (rows.has(id)) return false;
      rows.set(id, { id, status: "running", kind });
      return true;
    },
    change: async (id, status, detail) => Object.assign(rows.get(id), { status, detail }),
    publish: async (_date, phase, status) => calls.push([phase, status]),
  };
  const run = (phase, now = today) => runBackupCycle({
    phase, now, journal, config: { key: Buffer.alloc(32, 9) },
    snapshot: async alternate => {
      calls.push(["capture", alternate]);
      if (failures-- > 0) throw new Error("fixture failure");
      return payload;
    },
    upload: async () => ({ parts: ["part"], manifestHash: "a".repeat(64) }),
    alert: async () => { calls.push(["urgent"]); return true; },
  });
  return { rows, calls, run };
}

test("the early check verifies the day's receipt and later jobs skip both captures", async () => {
  const { run, calls } = scenario();
  assert.equal((await run("principal")).status, "stored");
  assert.equal((await run("check")).status, "verified");
  assert.equal((await run("retry")).status, "already_verified");
  assert.equal((await run("alternate")).status, "already_verified");
  assert.equal((await run("final")).status, "verified");
  assert.deepEqual(calls, [["capture", false], ["check", "completed"], ["final", "completed"]]);
});

test("a failed primary recovers on the next attempt and the second retry is skipped", async () => {
  const { run, calls } = scenario(1);
  await run("principal");
  await run("check");
  assert.equal((await run("retry")).status, "verified");
  assert.equal((await run("alternate")).status, "already_verified");
  await run("final");
  assert.deepEqual(calls, [
    ["capture", false], ["principal", "recovering"], ["check", "recovering"],
    ["capture", false], ["retry", "completed"], ["final", "completed"],
  ]);
});

test("two failures invoke the alternate capture exactly once, including concurrent invocations", async () => {
  const { run, calls } = scenario(2);
  await run("principal");
  await run("check");
  await run("retry");
  const results = await Promise.all([run("alternate"), run("alternate")]);
  assert.deepEqual(results.map(result => result.status).sort(), ["already_attempted", "verified"]);
  assert.equal(calls.filter(item => item[0] === "capture" && item[1] === true).length, 1);
  assert.equal((await run("final")).status, "verified");
  assert.ok(!calls.some(item => item[0] === "urgent"));
});

test("a stale or changed receipt cannot suppress the final urgent alert", async () => {
  const { run, rows, calls } = scenario(2);
  await run("principal");
  await run("retry");
  await run("alternate");
  const stored = [...rows.values()].find(row => row.status === "verified");
  const proof = JSON.parse(stored.detail);
  proof.detail += " ";
  stored.detail = JSON.stringify(proof);
  await Promise.all([run("final"), run("final")]);
  assert.equal(calls.filter(item => item[0] === "urgent").length, 1);
  assert.ok(calls.some(([phase, status]) => phase === "final" && status === "failed"));
  assert.equal((await run("check", new Date("2026-12-07T09:15:00Z"))).status, "recovering");
});

test("all failed attempts cause one final alert and never mark a failure as verified", async () => {
  const { run, calls } = scenario(3);
  await run("principal");
  await run("check");
  await run("retry");
  await run("alternate");
  await run("final");
  await run("final");
  assert.equal(calls.filter(item => item[0] === "urgent").length, 1);
  assert.ok(!calls.some(item => item[1] === "completed"));
});
