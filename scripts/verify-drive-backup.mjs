import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { decryptBackup } from "../src/lib/backups/backup-crypto.server.mjs";
import { recoverEncryptedBackup } from "../src/lib/backups/backup-multipart.server.mjs";
import { BACKUP_TABLES } from "../src/lib/backups/backup-snapshot.server.mjs";

const backupName = /^MARTGOR_[A-Za-z0-9_-]+\.enc\.json$/u;

async function verify(manifestPath, keyText) {
  const key = Buffer.from(keyText ?? "", "base64");
  if (key.length !== 32 || key.toString("base64") !== keyText) {
    throw new Error("key");
  }

  const manifestFile = resolve(manifestPath);
  const manifestEnvelope = JSON.parse(await readFile(manifestFile, "utf8"));
  const manifest = decryptBackup(manifestEnvelope, key);
  if (manifest.kind !== "martgor-backup-manifest" || !Array.isArray(manifest.files) ||
      manifest.files.length !== manifest.total || manifest.files.length < 1 ||
      manifest.files.length > 128) {
    throw new Error("manifest");
  }
  const names = new Set([basename(manifestFile)]);
  const envelopes = [];
  for (let index = 0; index < manifest.files.length; index++) {
    const file = manifest.files[index];
    if (!file || file.index !== index || typeof file.name !== "string" ||
        !backupName.test(file.name) || names.has(file.name)) {
      throw new Error("parts");
    }
    names.add(file.name);
    const envelope = JSON.parse(await readFile(join(dirname(manifestFile), file.name), "utf8"));
    if (decryptBackup(envelope, key).index !== index) throw new Error("parts");
    envelopes.push(envelope);
  }

  const snapshot = recoverEncryptedBackup(manifestEnvelope, envelopes, key);
  const tables = Object.keys(snapshot.tables ?? {});
  // Earlier verified backups predate the independent finance tables.
  const previousTables = BACKUP_TABLES.filter(name => !name.startsWith("ma2_pos_") && name !== "martgor_shop_expiry_notices");
  const legacyTables = previousTables.filter(name => ![
    "martgor_finance_automation_settings", "martgor_finance_period_reports",
    "martgor_shop_finance_accounts", "martgor_shop_finance_cuts",
    "martgor_shop_finance_debts", "martgor_shop_finance_moves",
  ].includes(name));
  const expected = [BACKUP_TABLES, previousTables, legacyTables].find(scope => scope.length === tables.length);
  if (snapshot.kind !== "martgor-business-data" || snapshot.schemaVersion !== 1 ||
      !expected ||
      !expected.every((name) => Array.isArray(snapshot.tables[name]))) {
    throw new Error("schema");
  }
  return { verified: true, parts: envelopes.length, tables: tables.length };
}

try {
  if (process.argv.length !== 3) throw new Error("usage");
  const result = await verify(process.argv[2], process.env.MA2_BACKUP_ENCRYPTION_KEY);
  console.log(JSON.stringify(result));
} catch {
  console.error("No se pudo verificar el respaldo. Comprueba la clave, el manifiesto y todas sus partes.");
  process.exitCode = 1;
}
