import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BACKUP_TABLES, readSnapshot } from "../src/lib/backups/backup-snapshot.server.mjs";

const migration = new URL(
  "../supabase/migrations/20261204003000_backup_shop_pos_notices_scope.sql",
  import.meta.url,
);

test("snapshot scope matches its RPC migration and includes recoverable application state", async () => {
  const sql = await readFile(migration, "utf8");
  const rpcTables = [
    ...sql.matchAll(/^\s*'([a-z0-9_]+)', \(select coalesce\(json_agg\(row_to_json\(t\)\)/gm),
  ].map((match) => match[1]);

  assert.deepEqual(BACKUP_TABLES, [...new Set(BACKUP_TABLES)].sort());
  assert.deepEqual(rpcTables, BACKUP_TABLES);
  for (const name of [
    "martgor_finance_automation_settings",
    "martgor_finance_period_reports",
    "martgor_shop_finance_accounts",
    "martgor_shop_finance_cuts",
    "martgor_shop_finance_debts",
    "martgor_shop_finance_moves",
    "app_backups",
    "menu_backups",
    "ma2_customer_identity_uses",
    "push_subscriptions",
  ]) {
    assert.ok(BACKUP_TABLES.includes(name), `${name} must be recoverable`);
  }
  for (const name of ["admin_sessions", "ma2_customer_sessions", "ma2_customer_limits"]) {
    assert.ok(!BACKUP_TABLES.includes(name), `${name} must stay ephemeral`);
  }
});

test("readSnapshot accepts a complete isolated fixture and preserves every table", async () => {
  const tables = Object.fromEntries(BACKUP_TABLES.map((name) => [name, []]));
  const result = await readSnapshot({
    rpc: async (name) => {
      assert.equal(name, "ma2_backup_snapshot_v3");
      return { data: tables, error: null };
    },
  });

  assert.equal(result.kind, "martgor-business-data");
  assert.equal(result.schemaVersion, 1);
  assert.deepEqual(result.tables, tables);
});

test("readSnapshot fails closed when the RPC omits tables or returns an error", async () => {
  const incomplete = Object.fromEntries(BACKUP_TABLES.slice(1).map((name) => [name, []]));
  await assert.rejects(
    readSnapshot({ rpc: async () => ({ data: incomplete, error: null }) }),
    /Snapshot scope mismatch/,
  );
  await assert.rejects(
    readSnapshot({ rpc: async () => ({ data: null, error: new Error("offline") }) }),
    /Snapshot unavailable/,
  );
});
