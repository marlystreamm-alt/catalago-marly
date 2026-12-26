import { encryptBackup, decryptBackup } from './backup-crypto.server.mjs';
import { isDeepStrictEqual } from 'node:util';

export function backupConfig(env) {
  const keyText = env.MA2_BACKUP_ENCRYPTION_KEY || '';
  const key = Buffer.from(keyText, 'base64');
  const token = env.MA2_BACKUP_AUTH_TOKEN || '';
  const url = new URL(env.MA2_BACKUP_WEBHOOK_URL || 'https://invalid.invalid');
  if (key.length !== 32 || key.toString('base64') !== keyText ||
      !/^[a-f0-9]{64}$/.test(token) ||
      url.origin !== 'https://script.google.com' ||
      !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) ||
      url.search || url.hash || url.username || url.password) {
    throw new Error('Invalid backup configuration');
  }
  return { key, token, url: url.href };
}

export async function sendBackup(payload, config, request = fetch) {
  const backup = encryptBackup(payload, config.key);
  if (!isDeepStrictEqual(decryptBackup(backup, config.key), payload)) {
    throw new Error('Backup recovery check failed');
  }
  if (backup.ciphertext.length > 10000000) throw new Error('Backup exceeds receiver limit');
  // Only routing metadata leaves the encrypted envelope. The receiver uses it
  // to identify complete backup sets for its separate maintenance trigger.
  const batch = payload?.kind === 'martgor-backup-part'
    ? { id: payload.batch, total: payload.total, index: payload.index }
    : payload?.kind === 'martgor-backup-manifest'
      ? { id: payload.batch, total: payload.total, index: 'manifest' }
      : undefined;
  const result = await requestBackupReceiver(config.url, { token: config.token, backup, batch }, {
    request, signal: AbortSignal.timeout(15000), redirectSignal: () => AbortSignal.timeout(10000),
  });
  const receipt = await result.json();
  if (receipt?.ok !== true || typeof receipt.id !== 'string' ||
      !/^[A-Za-z0-9_-]+$/.test(receipt.id) ||
      typeof receipt.nombre !== 'string' ||
      !/^MARTGOR_[A-Za-z0-9_-]+\.enc\.json$/.test(receipt.nombre)) {
    throw new Error('Backup receiver rejected request');
  }
  return { id: receipt.id, name: receipt.nombre };
}

export async function requestBackupReceiver(url, body, { request = fetch, signal, redirectSignal = signal }) {
  async function timedRequest(target, options, step) {
    const started=Date.now();
    try {
      const response=await request(target,options);
      if (!response.ok && ![301,302,303].includes(response.status))
        console.warn("ma2_receiver_http", {step,status:response.status,ms:Date.now()-started});
      return response;
    } catch (error) {
      console.warn("ma2_receiver_transport", {step,ms:Date.now()-started,
        reason:error?.name==="TimeoutError"?"timeout":"network"});
      throw error;
    }
  }
  const response = await timedRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal,
  }, "upload");
  let result = response;
  // Apps Script ContentService returns its output via a separate Google URL.
  if ([301, 302, 303].includes(response.status)) {
    const target = new URL(response.headers.get('location') || '');
    if (target.origin !== 'https://script.googleusercontent.com' ||
        target.username || target.password) throw new Error('Unexpected backup redirect');
    result = await timedRequest(target.href, {
      method: 'GET', redirect: 'error', signal: typeof redirectSignal === "function" ? redirectSignal() : redirectSignal,
    }, "receipt");
  }
  if (!result.ok) throw new Error('Backup receiver HTTP failure');
  return result;
}
