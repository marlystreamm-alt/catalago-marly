import { createHash, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { decryptBackup } from "../../src/lib/backups/backup-crypto.server.mjs";
import { recoverEncryptedBackup } from "../../src/lib/backups/backup-multipart.server.mjs";
import { BACKUP_TABLES } from "../../src/lib/backups/backup-snapshot.server.mjs";

const accessHash = Buffer.from("d6c85851932e3d461ce9e76e01dce7ebfa4eb386f07b141fe5f7e76680bc335e", "hex");
const downloadHost = /^sdmntpr[a-z0-9]+\.oaiusercontent\.com$/;

async function readEnvelope(source) {
  const url = new URL(source.url);
  if (url.protocol !== "https:" || !downloadHost.test(url.hostname) ||
      url.username || url.password || url.port || !url.searchParams.has("sig")) {
    throw new Error("source");
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(12000) });
  const size = Number(response.headers.get("content-length"));
  if (!response.ok || !Number.isInteger(size) || size < 1 || size > 8000000) {
    throw new Error("download");
  }
  return response.json();
}

function restoreRows(snapshot) {
  if (snapshot?.kind !== "martgor-business-data" || snapshot.schemaVersion !== 1 ||
      Object.keys(snapshot.tables ?? {}).length !== BACKUP_TABLES.length) {
    throw new Error("scope");
  }
  const db = new DatabaseSync(":memory:");
  const counts = {};
  try {
    db.exec("begin");
    for (const name of BACKUP_TABLES) {
      const rows = snapshot.tables[name];
      if (!Array.isArray(rows)) throw new Error("table");
      db.exec(`create table "${name}" (position integer primary key, data text not null)`);
      const insert = db.prepare(`insert into "${name}" values (?, ?)`);
      rows.forEach((row, position) => insert.run(position, JSON.stringify(row)));
      const records = db.prepare(`select position, data from "${name}" order by position`).iterate();
      let count = 0;
      for (const row of records) {
        if (row.position !== count || row.data !== JSON.stringify(rows[count])) {
          throw new Error("record");
        }
        count++;
      }
      if (count !== rows.length) throw new Error("count");
      counts[name] = count;
    }
    db.exec("commit");
    return counts;
  } finally {
    db.close();
  }
}

export default async function verifyDriveBackup(request, context) {
  const access = request.headers.get("authorization") ?? "";
  const supplied = createHash("sha256").update(access.slice(7)).digest();
  if (request.method !== "POST" || context?.deploy?.context !== "production" ||
      !access.startsWith("Bearer ") || !timingSafeEqual(supplied, accessHash)) {
    return new Response(null, { status: 404 });
  }
  let stage = "input";
  try {
    const body = await request.text();
    if (body.length > 6000) throw new Error("request");
    const { manifest, parts } = JSON.parse(body);
    if (!Array.isArray(parts) || parts.length !== 4) throw new Error("parts");
    const key = Buffer.from(process.env.MA2_BACKUP_ENCRYPTION_KEY ?? "", "base64");
    if (key.length !== 32) throw new Error("key");
    stage = "download";
    const [manifestEnvelope, ...partEnvelopes] = await Promise.all(
      [manifest, ...parts].map(readEnvelope),
    );
    stage = "integrity";
    const details = decryptBackup(manifestEnvelope, key);
    if (details.kind !== "martgor-backup-manifest" || details.total !== parts.length ||
        details.files?.length !== parts.length ||
        details.files.some((file, index) => file.index !== index ||
          file.id !== parts[index].id || file.name !== parts[index].name)) {
      throw new Error("manifest");
    }
    const snapshot = recoverEncryptedBackup(manifestEnvelope, partEnvelopes, key);
    stage = "restore";
    const counts = restoreRows(snapshot);
    return Response.json({
      verified: true,
      snapshotAt: snapshot.createdAt,
      parts: parts.length,
      records: Object.values(counts).reduce((total, count) => total + count, 0),
      counts,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ verified: false, stage }, { status: 500 });
  }
}
