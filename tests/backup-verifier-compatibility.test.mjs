import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { BACKUP_TABLES } from "../src/lib/backups/backup-snapshot.server.mjs";
import { encryptBackup } from "../src/lib/backups/backup-crypto.server.mjs";
import { packBackup } from "../src/lib/backups/backup-multipart.server.mjs";

test("recovery verifier accepts current and prior backups and rejects incomplete scopes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "martgor-restore-"));
  const key = randomBytes(32);
  async function check(names) {
    const payload = { kind: "martgor-business-data", schemaVersion: 1,
      tables: Object.fromEntries(names.map(name => [name, [{ fixture: name }]])) };
    const { manifest, parts } = packBackup(payload);
    manifest.files = parts.map((part, index) => ({ index, id: "fixture-" + index, name: `MARTGOR_part_${index}.enc.json` }));
    for (let i = 0; i < parts.length; i++) {
      await writeFile(join(directory, manifest.files[i].name), JSON.stringify(encryptBackup(parts[i],key)));
    }
    const path = join(directory, "MARTGOR_manifest.enc.json");
    await writeFile(path, JSON.stringify(encryptBackup(manifest,key)));
    return spawnSync(process.execPath, ["scripts/verify-drive-backup.mjs",path], {
      env: { ...process.env, MA2_BACKUP_ENCRYPTION_KEY: key.toString("base64") }, encoding: "utf8",
    });
  }
  try {
    const previous = BACKUP_TABLES.filter(name => !name.startsWith("ma2_pos_") && name !== "martgor_shop_expiry_notices");
    const legacy = previous.filter(name => !name.startsWith("martgor_finance_") && !name.startsWith("martgor_shop_finance_"));
    const current = await check(BACKUP_TABLES);
    assert.equal(current.status, 0);
    assert.equal(JSON.parse(current.stdout).restoredRecords, BACKUP_TABLES.length);
    assert.equal((await check(previous)).status, 0);
    assert.equal((await check(legacy)).status, 0);
    assert.notEqual((await check(legacy.slice(1))).status, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
