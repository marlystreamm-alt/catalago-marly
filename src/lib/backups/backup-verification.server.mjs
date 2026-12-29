import { createHash, createHmac, randomBytes } from "node:crypto";
import { decryptBackup } from "./backup-crypto.server.mjs";
import { recoverBackup } from "./backup-multipart.server.mjs";
import { BACKUP_TABLES } from "./backup-snapshot.server.mjs";
import { requestBackupReceiver } from "./backup-transport.server.mjs";

const driveId = /^[A-Za-z0-9_-]{10,128}$/;
const backupName = /^MARTGOR_[A-Za-z0-9_-]+\.enc\.json$/u;
const maxPartResponse = 10000512;
const maxBatchBytes = 64 * 1024 * 1024;
const prePlanner = BACKUP_TABLES.filter(name => name !== "ma2_planner");
// Historical verification is independent of the current UI/backup flags.
// Exact table sets, not just counts, remain mandatory.
const withPlanner = ["ma2_planner", ...prePlanner];
const previousTables = prePlanner.filter(name => !name.startsWith("ma2_pos_") && name !== "martgor_shop_expiry_notices");
const legacyTables = previousTables.filter(name => ![
  "martgor_finance_automation_settings", "martgor_finance_period_reports",
  "martgor_shop_finance_accounts", "martgor_shop_finance_cuts",
  "martgor_shop_finance_debts", "martgor_shop_finance_moves",
].includes(name));

export function backupManifestId(value) {
  if (driveId.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.origin !== "https://drive.google.com" || url.username || url.password) return null;
    const id = /^\/file\/d\/([A-Za-z0-9_-]+)(?:\/view)?\/?$/.exec(url.pathname)?.[1] ??
      (url.pathname === "/open" ? url.searchParams.get("id") : null);
    return id && driveId.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function verifiedBackupCounts(snapshot) {
  const length = Object.keys(snapshot?.tables ?? {}).length;
  const scope = [withPlanner, prePlanner, previousTables, legacyTables].find(tables => tables.length === length);
  if (snapshot?.kind !== "martgor-business-data" || snapshot.schemaVersion !== 1 ||
      !scope || !scope.every(name => Array.isArray(snapshot.tables[name]))) {
    throw new Error("Invalid backup scope");
  }
  return {
    tables: scope.length,
    records: scope.reduce((total, name) => total + snapshot.tables[name].length, 0),
  };
}

export function checkedManifest(manifest, maxParts = 128) {
  if (manifest?.kind !== "martgor-backup-manifest" || manifest.version !== 1 ||
      !Array.isArray(manifest.files) || manifest.files.length !== manifest.total ||
      manifest.files.length < 1 || manifest.files.length > maxParts) throw new Error("Invalid manifest");
  const names = new Set();
  for (const [index, file] of manifest.files.entries()) {
    if (file?.index !== index || typeof file.name !== "string" ||
        !backupName.test(file.name) || names.has(file.name)) throw new Error("Invalid part name");
    names.add(file.name);
  }
  return manifest.files;
}

async function boundedJson(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing receiver body");
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("Receiver body too large");
      chunks.push(value);
    }
    return { body: JSON.parse(Buffer.concat(chunks, size).toString("utf8")), size };
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function verifyDriveBackup(manifestId, config, request = fetch, expected = null) {
  if (!driveId.test(manifestId)) throw new Error("Invalid manifest ID");
  const lease = randomBytes(16).toString("hex");
  const runSignal = AbortSignal.timeout(45000);
  async function call(action, file = "") {
    const ts = Date.now();
    const message = JSON.stringify(["ma2-drive-read-v1", action, manifestId, lease, file, ts]);
    const mac = createHmac("sha256", config.token).update(message).digest("hex");
    const signal = action === "finish" ? AbortSignal.timeout(3000) : runSignal;
    const result = await requestBackupReceiver(config.url, {
      operation: "ma2-backup-read-v1", action, manifest: manifestId, lease, file, ts, mac,
    }, { request, signal });
    return boundedJson(result, action === "part" ? maxPartResponse : 66560);
  }

  let release = true;
  try {
    const { body: start } = await call("start");
    if (start?.ok === false && start.busy === true) {
      release = false;
      return { status: "busy" };
    }
    if (start?.ok !== true) return { status: "unavailable" };
    const manifest = decryptBackup(start.envelope, config.key);
    const files = checkedManifest(manifest, 16);
    if (expected && (manifest.batch !== expected.batch || manifest.total !== expected.parts ||
        manifest.sha256 !== expected.compressedHash || manifest.rawSha256 !== expected.rawHash))
      throw new Error("Interrupted batch mismatch");
    if (manifest.batch !== start.batch || manifest.total !== start.total ||
        !files.every(file => typeof file.id === "string" && driveId.test(file.id) && file.id !== manifestId) ||
        new Set(files.map(file => file.id)).size !== files.length) throw new Error("Backup manifest mismatch");

    let size = 0;
    const parts = [];
    for (let index = 0; index < files.length; index += 2) {
      const responses = await Promise.allSettled(files.slice(index, index + 2).map(file => call("part", file.id)));
      for (const response of responses) {
        if (response.status !== "fulfilled" || response.value.body?.ok !== true) throw new Error("Part unavailable");
        size += response.value.size;
        if (size > maxBatchBytes) throw new Error("Backup exceeds verification limit");
        parts.push(decryptBackup(response.value.body.envelope, config.key));
      }
    }
    if (parts.some((part, index) => part.index !== index)) throw new Error("Part order mismatch");
    const counts = verifiedBackupCounts(recoverBackup(manifest, parts));
    if (expected && (counts.tables !== expected.tables || counts.records !== expected.records))
      throw new Error("Interrupted snapshot mismatch");
    return { status: "verified", parts: parts.length, ...counts,
      ...(expected ? {manifestHash:createHash("sha256").update(JSON.stringify(manifest)).digest("hex")} : {}) };
  } finally {
    if (release) await call("finish").catch(() => {});
  }
}
