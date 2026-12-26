import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { backupConfig } from "./backup-transport.server.mjs";
import { sendMultipartBackup } from "./backup-multipart.server.mjs";
import { BACKUP_TABLES, readSnapshot } from "./backup-snapshot.server.mjs";

const attempts = ["principal", "retry", "alternate"];
const utcMinute = { principal: 540, check: 555, retry: 570, alternate: 600, final: 660 };
const logChannel = "martgor_backup";
const attemptKind = "backup_cycle";
const monterreyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Monterrey" });

function slotId(date, slot) {
  const hex = createHash("sha256").update(`martgor-backup-v1:${date}:${slot}`).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

function sign(detail, key) {
  return createHmac("sha256", key).update("martgor-backup-receipt:v1:").update(detail).digest();
}

function receiptMatches(row, date, key) {
  if (!["stored", "verified"].includes(row?.status)) return false;
  try {
    const { detail, signature } = JSON.parse(row.detail);
    const actual = Buffer.from(signature, "hex");
    const expected = sign(detail, key);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
    const proof = JSON.parse(detail);
    return proof.date === date && proof.job === row.id && proof.tables === BACKUP_TABLES.length &&
      /^[a-f0-9]{64}$/.test(proof.manifestHash) && Number.isSafeInteger(proof.records) &&
      proof.records >= 0 && Number.isInteger(proof.parts) && proof.parts > 0;
  } catch {
    return false;
  }
}

export function recoveryJournal(db) {
  async function change(id, status, detail = "") {
    const result = await db.from("notification_log").update({ status, detail }).eq("id", id).select("id").single();
    if (result.error) throw new Error("backup journal update failed");
  }
  return {
    async attempts(date) {
      const ids = attempts.map(slot => slotId(date, slot));
      const result = await db.from("notification_log").select("id,status,detail").in("id", ids);
      if (result.error) throw new Error("backup journal lookup failed");
      return result.data ?? [];
    },
    async claim(id, kind = attemptKind) {
      const result = await db.from("notification_log").insert({
        id, channel: logChannel, kind, status: "running",
      });
      if (result.error?.code === "23505") return false;
      if (result.error) throw new Error("backup journal claim failed");
      return true;
    },
    change,
    async publish(date, phase, status, detail) {
      const result = await db.from("notification_log").upsert({
        id: slotId(date, phase + "-health"), channel: logChannel, kind: "daily_backup",
        status, detail, created_at: new Date().toISOString(),
      }, { onConflict: "id" });
      if (result.error) throw new Error("backup health write failed");
    },
  };
}

export async function runBackupCycle({ phase, now = new Date(), journal, snapshot, upload, config, alert }) {
  const date = monterreyDate.format(now);
  const key = config?.key;
  const rows = await journal.attempts(date);
  const proof = key && rows.find(row => receiptMatches(row, date, key));

  async function confirm(row) {
    await journal.change(row.id, "verified", row.detail);
    await journal.publish(date, phase, "completed", "Respaldo cifrado verificado");
    return { status: "verified" };
  }

  if (proof) {
    if (phase === "check" || phase === "final" || proof.status === "stored") return confirm(proof);
    return { status: "already_verified" };
  }
  if (phase === "check") {
    await journal.publish(date, phase, "recovering", "Respaldo pendiente de recuperación");
    return { status: "recovering" };
  }
  if (phase === "final") {
    await journal.publish(date, phase, "failed", "Sin respaldo verificado después de los reintentos");
    const id = slotId(date, "urgent-alert");
    if (await journal.claim(id, "backup_urgent_alert")) {
      try {
        await journal.change(id, await alert() ? "completed" : "failed");
      } catch {
        await journal.change(id, "failed");
      }
    }
    return { status: "failed" };
  }

  const id = slotId(date, phase);
  if (!await journal.claim(id)) return { status: "already_attempted" };
  let stage = "configuration";
  let stored;
  try {
    if (!config) throw new Error("configuration unavailable");
    stage = "snapshot";
    const payload = await snapshot(phase === "alternate");
    stage = "encrypt_and_upload";
    const receipt = await upload(payload, phase === "alternate"
      ? { ...config, partSize: 1024 * 1024 } : config);
    stage = "receipt";
    if (!Array.isArray(receipt.parts) || receipt.parts.length < 1 ||
        typeof receipt.manifestHash !== "string" || !/^[a-f0-9]{64}$/.test(receipt.manifestHash)) {
      throw new Error("invalid receiver evidence");
    }
    const detail = JSON.stringify({
      date, job: id, manifestHash: receipt.manifestHash, parts: receipt.parts.length,
      tables: Object.keys(payload.tables).length,
      records: Object.values(payload.tables).reduce((n, records) => n + records.length, 0),
    });
    const signed = JSON.stringify({ detail, signature: sign(detail, key).toString("hex") });
    stored = { id, status: "stored", detail: signed };
    if (!receiptMatches(stored, date, key)) throw new Error("invalid integrity proof");
    // Retrying the small, signed receipt must never repeat the snapshot or upload.
    try {
      await journal.change(id, stored.status, stored.detail);
    } catch {
      const saved = (await journal.attempts(date)).find(row => row.id === id);
      if (saved?.detail === stored.detail && receiptMatches(saved, date, key)) {
        if (saved.status === "verified") return { status: "already_verified" };
      } else if (saved?.status === "running") {
        await journal.change(id, stored.status, stored.detail);
      } else {
        throw new Error("Unconfirmed backup receipt");
      }
    }
  } catch (error) {
    // Never overwrite a possibly committed receipt on an ambiguous response.
    if (stored && receiptMatches(stored, date, key)) {
      await journal.publish(date, phase, "recovering", "Acuse de respaldo por verificar");
      return { status: "attempt_failed", stage: "receipt" };
    }
    const reason = new Map([
      ["Snapshot exceeds recovery limit","snapshot_size"],
      ["Backup exceeds receiver limit","receiver_size"],
      ["Backup receiver HTTP failure","http"],
      ["Backup receiver rejected request","rejected"],
      ["Local recovery failed","recovery"],
      ["Backup recovery check failed","cipher_check"],
      ["Unexpected backup redirect","redirect"],
      ["Duplicate file receipt","duplicate"],
      ["Invalid manifest receipt","manifest"],
      ["Missing part receipt","part"],
    ]).get(error?.message) ?? (error?.name === "TimeoutError" ? "timeout" : "unknown");
    await journal.change(id, "failed", stage + ":" + reason);
    await journal.publish(date, phase, "recovering", "Respaldo pendiente de recuperación");
    return { status: "attempt_failed", stage };
  }
  return phase === "principal" ? { status: "stored" } : confirm(stored);
}

export async function scheduledBackup(phase, context, db, alert) {
  if (context?.deploy?.context !== "production" || process.env.MA2_BACKUP_MODE !== "live") {
    return Response.json({ ok: true, disabled: true });
  }
  const now = new Date();
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (minutes < utcMinute[phase] || minutes >= utcMinute[phase] + 15) {
    return Response.json({ ok: true, status: "outside_window" });
  }
  let config;
  try {
    config = backupConfig(process.env);
  } catch {
    // Keep the recovery cycle and final notification active on misconfiguration.
  }
  try {
    const result = await runBackupCycle({
      phase, now, journal: recoveryJournal(db), config, alert,
      snapshot: alternate => readSnapshot(db, alternate),
      upload: (data, settings) => sendMultipartBackup(data, settings, undefined, true),
    });
    return Response.json({ ok: result.status !== "failed" && result.status !== "attempt_failed", ...result });
  } catch {
    console.error("martgor_backup_cycle_unavailable", phase);
    if (phase === "final") {
      try { await alert(); } catch { console.warn("martgor_backup_final_notice_unavailable"); }
    }
    return Response.json({ ok: false, status: "unavailable" }, { status: 500 });
  }
}
