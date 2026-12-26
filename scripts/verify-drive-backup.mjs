import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { basename, dirname, join, resolve } from "node:path";
import { decryptBackup } from "../src/lib/backups/backup-crypto.server.mjs";
import { recoverEncryptedBackup } from "../src/lib/backups/backup-multipart.server.mjs";
import { checkedManifest, verifiedBackupCounts } from "../src/lib/backups/backup-verification.server.mjs";

function restoreRows(tables) {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("begin");
    let restoredRecords = 0;
    for (const name of Object.keys(tables)) {
      const rows = tables[name];
      db.exec(`create table "${name}" (position integer primary key, data text not null)`);
      const insert = db.prepare(`insert into "${name}" values (?, ?)`);
      rows.forEach((row, position) => insert.run(position, JSON.stringify(row)));
      let count = 0;
      for (const row of db.prepare(`select position, data from "${name}" order by position`).iterate()) {
        if (row.position !== count || row.data !== JSON.stringify(rows[count])) throw new Error("restore");
        count++;
      }
      if (count !== rows.length) throw new Error("restore");
      restoredRecords += count;
    }
    db.exec("commit");
    return restoredRecords;
  } finally {
    db.close();
  }
}

async function verify(manifestPath, keyText) {
  const key = Buffer.from(keyText ?? "", "base64");
  if (key.length !== 32 || key.toString("base64") !== keyText) {
    throw new Error("key");
  }

  try {
    const manifestFile = resolve(manifestPath);
    const manifestEnvelope = JSON.parse(await readFile(manifestFile, "utf8"));
    const manifest = decryptBackup(manifestEnvelope, key);
    const files = checkedManifest(manifest);
    const names = new Set([basename(manifestFile)]);
    const envelopes = [];
    for (const [index, file] of files.entries()) {
      if (names.has(file.name)) throw new Error("parts");
      names.add(file.name);
      const envelope = JSON.parse(await readFile(join(dirname(manifestFile), file.name), "utf8"));
      if (decryptBackup(envelope, key).index !== index) throw new Error("parts");
      envelopes.push(envelope);
    }

    const snapshot = recoverEncryptedBackup(manifestEnvelope, envelopes, key);
    const { tables } = verifiedBackupCounts(snapshot);
    return {
      verified: true, parts: envelopes.length, tables,
      restoredRecords: restoreRows(snapshot.tables),
    };
  } finally {
    key.fill(0);
  }
}

try {
  if (process.argv.length !== 3) throw new Error("usage");
  const keyText = process.env.MA2_BACKUP_ENCRYPTION_KEY;
  delete process.env.MA2_BACKUP_ENCRYPTION_KEY;
  const result = await verify(process.argv[2], keyText);
  console.log(JSON.stringify(result));
} catch {
  console.error("No se pudo verificar el respaldo. Comprueba la clave, el manifiesto y todas sus partes.");
  process.exitCode = 1;
}
