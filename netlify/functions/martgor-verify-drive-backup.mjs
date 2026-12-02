import { DatabaseSync } from "node:sqlite";
import { decryptBackup } from "../../src/lib/backups/backup-crypto.server.mjs";
import { recoverBackup } from "../../src/lib/backups/backup-multipart.server.mjs";
import { BACKUP_TABLES } from "../../src/lib/backups/backup-snapshot.server.mjs";

const fileName = /^MARTGOR_[A-Za-z0-9_-]+\.enc\.json$/u;
const maxFileBytes = 10_000_500;

async function download(source, request) {
  if (!source || !fileName.test(source.name) || typeof source.url !== "string") {
    throw new Error("source");
  }
  const url = new URL(source.url);
  if (
    url.protocol !== "https:" ||
    !/^sdmntpr[a-z0-9]+\.oaiusercontent\.com$/u.test(url.hostname) ||
    !url.pathname.startsWith("/files/") ||
    url.username ||
    url.password ||
    url.port ||
    url.hash
  ) {
    throw new Error("url");
  }
  const response = await request(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("download");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== source.size || bytes.length < 1 || bytes.length > maxFileBytes) {
    throw new Error("length");
  }
  return JSON.parse(bytes.toString("utf8"));
}

export async function verifyDriveSources(sources, key, request = fetch) {
  if (!Array.isArray(sources) || sources.length !== 4) throw new Error("sources");
  if (new Set(sources.map((source) => source?.name)).size !== sources.length) {
    throw new Error("duplicate");
  }

  const [manifest, ...parts] = await Promise.all(
    sources.map(async (source) => decryptBackup(await download(source, request), key)),
  );
  if (
    !Array.isArray(manifest.files) ||
    manifest.files.length !== parts.length ||
    manifest.files.some(
      (file, index) => file.index !== index || file.name !== sources[index + 1].name,
    )
  ) {
    throw new Error("manifest");
  }

  const snapshot = recoverBackup(manifest, parts);
  if (
    snapshot.kind !== "martgor-business-data" ||
    snapshot.schemaVersion !== 1 ||
    Object.keys(snapshot.tables ?? {}).length !== BACKUP_TABLES.length ||
    !BACKUP_TABLES.every((name) => Array.isArray(snapshot.tables[name]))
  ) {
    throw new Error("schema");
  }

  const isolatedDatabase = new DatabaseSync(":memory:");
  try {
    isolatedDatabase.exec("BEGIN");
    let rows = 0;
    for (const name of BACKUP_TABLES) {
      const table = '"' + name + '"';
      isolatedDatabase.exec(
        "CREATE TABLE " + table + " (ordinal INTEGER PRIMARY KEY, row JSON NOT NULL)",
      );
      const write = isolatedDatabase.prepare(
        "INSERT INTO " + table + " (ordinal, row) VALUES (?, ?)",
      );
      const data = snapshot.tables[name].map((row) => JSON.stringify(row));
      data.forEach((row, index) => write.run(index, row));
      const saved = isolatedDatabase
        .prepare("SELECT row FROM " + table + " ORDER BY ordinal")
        .all();
      if (saved.length !== data.length || saved.some(({ row }, index) => row !== data[index])) {
        throw new Error("restore");
      }
      rows += saved.length;
    }
    isolatedDatabase.exec("COMMIT");
    return { verified: true, parts: parts.length, tables: BACKUP_TABLES.length, rows };
  } finally {
    isolatedDatabase.close();
  }
}

export default async function (_request, context) {
  const sourceText = process.env.MA2_BACKUP_RECOVERY_SOURCES;
  if (context?.deploy?.context !== "production" || !sourceText) {
    return Response.json({ disabled: true });
  }

  let stage = "configuration";
  try {
    const encodedKey = process.env.MA2_BACKUP_ENCRYPTION_KEY;
    const key = Buffer.from(encodedKey ?? "", "base64");
    if (key.length !== 32 || key.toString("base64") !== encodedKey) throw new Error("key");
    const sources = JSON.parse(sourceText);
    stage = "download_and_restore";
    const result = await verifyDriveSources(sources, key);
    console.info("martgor_drive_restore_verified", JSON.stringify(result));
    return Response.json(result);
  } catch {
    // Neither source links, secret values, contents nor provider errors go to logs.
    console.error("martgor_drive_restore_failed", JSON.stringify({ stage }));
    return Response.json({ verified: false, stage }, { status: 500 });
  }
}

// Netlify's scheduled handler is manually invoked for this one-off verification.
export const config = { schedule: "0 0 29 2 *" };
