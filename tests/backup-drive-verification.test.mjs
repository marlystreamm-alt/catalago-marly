import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { encryptBackup } from "../src/lib/backups/backup-crypto.server.mjs";
import { packBackup } from "../src/lib/backups/backup-multipart.server.mjs";
import { BACKUP_TABLES } from "../src/lib/backups/backup-snapshot.server.mjs";
import { backupManifestId, verifyDriveBackup } from "../src/lib/backups/backup-verification.server.mjs";

const receiverSource = await readFile(new URL("../scripts/apps-script/backup-verification.gs", import.meta.url), "utf8");
const folder = "synthetic-backup-folder";
const config = { token: randomBytes(32).toString("hex"), key: randomBytes(32), url: "https://script.google.com/macros/s/fixture/exec" };
const manifestId = "synthetic_manifest_01";
const snapshot = { kind: "martgor-business-data", schemaVersion: 1,
  tables: Object.fromEntries(BACKUP_TABLES.map(name => [name, name === "catalog_app_state" ? [{ value: "private fixture" }] : []])) };

function fixture() {
  const files = new Map();
  const state = new Map();
  const { parts, manifest } = packBackup(snapshot, 200);
  const stamp = "MARTGOR_2026-12-14T10-02-13-020Z_" + manifest.batch + "_";
  const descriptors = parts.map((part, index) => {
    const id = "synthetic_part_0" + index;
    const name = stamp + "p" + index + "of" + parts.length + ".enc.json";
    files.set(id, { name, envelope: encryptBackup(part, config.key) });
    return { id, name, index };
  });
  files.set(manifestId, {
    name: stamp + "mof" + parts.length + ".enc.json",
    envelope: encryptBackup({ ...manifest, files: descriptors }, config.key),
  });
  const context = vm.createContext({
    respuesta: data => JSON.stringify(data),
    ma2BackupFolderId_: () => folder,
    Utilities: {
      Charset: { UTF_8: "UTF-8" },
      computeHmacSha256Signature: (message, secret) => [...createHmac("sha256", secret).update(message).digest()],
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => state.get(key), setProperty: (key, value) => state.set(key, value),
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    DriveApp: { getFileById: id => {
      const row = files.get(id);
      if (!row) throw new Error("not found");
      const data = JSON.stringify(row.envelope);
      return {
        getName: () => row.name, getSize: () => data.length, isTrashed: () => false,
        getDescription: () => "martgor-encrypted-backup-batch-v1",
        getParents: () => {
          let visited = false;
          return {
            hasNext: () => !visited,
            next: () => { visited = true; return { getId: () => row.outside ? "different-folder" : folder }; },
          };
        },
        getBlob: () => ({ getDataAsString: () => data }),
      };
    } },
  });
  vm.runInContext(receiverSource, context);
  const invoke = data => JSON.parse(context.ma2ReadBackup_(data, config.token));
  const request = async (_url, options) => new Response(JSON.stringify(invoke(JSON.parse(options.body))));
  return { files, invoke, request, descriptors, parts };
}

function start(signedBy = config.token, ts = Date.now()) {
  const data = { action: "start", manifest: manifestId, lease: randomBytes(16).toString("hex"), file: "", ts };
  const payload = JSON.stringify(["ma2-drive-read-v1", data.action, data.manifest, data.lease, data.file, ts]);
  return { ...data, mac: createHmac("sha256", signedBy).update(payload).digest("hex") };
}

test("verifies ciphertext end to end and returns only counts; a duplicate is busy", async () => {
  const { request, parts } = fixture();
  const result = await verifyDriveBackup(manifestId, config, request);
  assert.deepEqual(result, { status: "verified", parts: parts.length, tables: BACKUP_TABLES.length, records: 1 });
  assert.deepEqual(await verifyDriveBackup(manifestId, config, request), { status: "busy" });
});

test("rejects forged, stale, wrong-folder and simultaneous requests", async () => {
  const f = fixture();
  assert.deepEqual(f.invoke(start("wrong token")), { ok: false });
  assert.deepEqual(f.invoke(start(config.token, Date.now() - 31000)), { ok: false });
  f.files.get(manifestId).outside = true;
  assert.deepEqual(f.invoke(start()), { ok: false });
  f.files.get(manifestId).outside = false;
  assert.equal(f.invoke(start()).ok, true);
  assert.deepEqual(f.invoke(start()), { ok: false, busy: true });
});

test("rejects an altered backup and accepts only Drive links or file IDs", async () => {
  const f = fixture();
  const part = f.files.get(f.descriptors[0].id);
  const oldTag = part.envelope.tag;
  part.envelope.tag = (oldTag[0] === "A" ? "B" : "A") + oldTag.slice(1);
  await assert.rejects(verifyDriveBackup(manifestId, config, f.request));
  assert.equal(backupManifestId("https://drive.google.com/file/d/" + manifestId + "/view?usp=sharing"), manifestId);
  assert.equal(backupManifestId("https://drive.google.com.evil.test/file/d/" + manifestId + "/view"), null);
  assert.equal(backupManifestId("https://drive.google.com@evil.test/file/d/" + manifestId + "/view"), null);
});

test("verification requires a revocable main admin session and does not update its activity", async () => {
  const { default: ts } = await import("typescript");
  const module = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  const source = await readFile(new URL("../src/lib/backups/backup-verification.functions.ts", import.meta.url), "utf8");
  const imports = {
    "@tanstack/react-start": module("export const createServerFn=()=>({validator:v=>({handler:h=>d=>h({data:v(d)})})});"),
    "@tanstack/react-start/server": module("export const setResponseHeader=(k,v)=>{globalThis.ma2TestAuth.header=[k,v]};"),
    "@/lib/sessions.server": module(`export async function requireServerSession(token, owner, options) {
      globalThis.ma2TestAuth.checks.push({owner,options});
      if(token !== 'ma2s_' + 'a'.repeat(43)) throw new Error('revoked or owner session');
    }`),
    "@/integrations/supabase/client.server": module(`export const supabaseAdmin={from:()=>({
      select:()=>({eq:()=>({single:async()=>({data:{admin_must_change:globalThis.ma2TestAuth.mustChange}})})})
    })};`),
    "./backup-verification.server.mjs": module(`export const backupManifestId=id=>id;
      export const verifyDriveBackup=async()=> {
        globalThis.ma2TestAuth.verifications++;
        return {status:'verified',parts:4,tables:59,records:1};
      };`),
    "./backup-transport.server.mjs": module("export const backupConfig=()=>({key:Buffer.alloc(32)});"),
    zod: import.meta.resolve("zod"),
  };
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  for (const [name, uri] of Object.entries(imports)) code = code.replaceAll(JSON.stringify(name), JSON.stringify(uri));
  const { verifyBackup } = await import(module(code));
  globalThis.ma2TestAuth = { checks: [], verifications: 0, mustChange: true };
  const verified = { token: "ma2s_" + "a".repeat(43), manifest: manifestId };
  await assert.rejects(async () => verifyBackup({ ...verified, token: "password" }));
  assert.deepEqual(await verifyBackup({ ...verified, token: "ma2s_" + "b".repeat(43) }), { status: "unauthorized" });
  assert.deepEqual(await verifyBackup(verified), { status: "unauthorized" });
  assert.equal(globalThis.ma2TestAuth.verifications, 0);
  globalThis.ma2TestAuth.mustChange = false;
  assert.equal((await verifyBackup(verified)).status, "verified");
  assert.deepEqual(globalThis.ma2TestAuth.header, ["Cache-Control", "private, no-store"]);
  assert(globalThis.ma2TestAuth.checks.every(a => a.owner === undefined && a.options.trackActivity === false));
  delete globalThis.ma2TestAuth;
});
