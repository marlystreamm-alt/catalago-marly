import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
const AAD = Buffer.from('martgor-backup:v1:aes-256-gcm');
function validateKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('A 32-byte backup key is required');
}
function decode(value, length) {
  if (typeof value !== 'string') throw new Error('Invalid backup field');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value || (length !== undefined && bytes.length !== length)) throw new Error('Invalid backup field');
  return bytes;
}
export function encryptBackup(payload, key) {
  validateKey(key);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return { version: 1, algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
}
export function decryptBackup(envelope, key) {
  validateKey(key);
  if (envelope?.version !== 1 || envelope.algorithm !== 'aes-256-gcm') throw new Error('Unsupported backup format');
  const decipher = createDecipheriv('aes-256-gcm', key, decode(envelope.iv, 12), { authTagLength: 16 });
  decipher.setAAD(AAD);
  decipher.setAuthTag(decode(envelope.tag, 16));
  const plaintext = Buffer.concat([decipher.update(decode(envelope.ciphertext)), decipher.final()]);
  return JSON.parse(plaintext.toString('utf8'));
}
