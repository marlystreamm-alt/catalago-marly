import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { sendBackup } from './backup-transport.server.mjs';
import { decryptBackup } from './backup-crypto.server.mjs';

const MAX_RAW = 128 * 1024 * 1024;
const MAX_PART = 4 * 1024 * 1024;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export function packBackup(payload, partSize = MAX_PART) {
  if (!Number.isInteger(partSize) || partSize < 1 || partSize > MAX_PART) throw new Error('Invalid part size');
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  if (raw.length > MAX_RAW) throw new Error('Snapshot exceeds recovery limit');
  const compressed = gzipSync(raw);
  const batch = randomUUID();
  const parts = [];
  const total = Math.ceil(compressed.length / partSize);
  for (let index = 0; index < total; index++) {
    const bytes = compressed.subarray(index * partSize, (index + 1) * partSize);
    parts.push({kind:'martgor-backup-part',version:1,batch,index,total,sha256:sha(bytes),data:bytes.toString('base64')});
  }
  const manifest = {kind:'martgor-backup-manifest',version:1,batch,compression:'gzip',total,rawBytes:raw.length,compressedBytes:compressed.length,sha256:sha(compressed),rawSha256:sha(raw)};
  return {parts,manifest};
}

export function recoverBackup(manifest, parts) {
  if (manifest?.kind !== 'martgor-backup-manifest' || manifest.version !== 1 ||
      manifest.compression !== 'gzip' || !Number.isInteger(manifest.total) ||
      manifest.total < 1 || parts.length !== manifest.total ||
      !Number.isInteger(manifest.rawBytes) || manifest.rawBytes > MAX_RAW ||
      manifest.rawBytes < 1) throw new Error('Invalid manifest');
  const ordered = [...parts].sort((a,b)=>a.index-b.index);
  const chunks = ordered.map((p,index)=>{
    if (p.kind !== 'martgor-backup-part' || p.version !== 1 || p.batch !== manifest.batch ||
        p.index !== index || p.total !== manifest.total || typeof p.data !== 'string') throw new Error('Invalid part');
    const b = Buffer.from(p.data,'base64');
    if (b.toString('base64') !== p.data || b.length > MAX_PART || sha(b) !== p.sha256) throw new Error('Corrupted part');
    return b;
  });
  const compressed = Buffer.concat(chunks);
  if (compressed.length !== manifest.compressedBytes || sha(compressed) !== manifest.sha256) throw new Error('Corrupted backup');
  const raw = gunzipSync(compressed,{maxOutputLength:MAX_RAW});
  if (raw.length !== manifest.rawBytes || sha(raw) !== manifest.rawSha256) throw new Error('Corrupted snapshot');
  return JSON.parse(raw.toString('utf8'));
}

export async function sendMultipartBackup(payload,config,send=sendBackup, includeEvidence=false) {
  // Leave headroom for nested base64 and receiver processing on recovery.
  const {parts,manifest} = packBackup(payload,config.partSize ?? MAX_PART);
  if (!isDeepStrictEqual(recoverBackup(manifest,parts),payload)) throw new Error('Local recovery failed');
  const files = [];
  async function transmit(value,part) {
    try { return await send(value,config); }
    catch(error) {
      console.warn("ma2_backup_transfer_failed",{part,total:parts.length});
      throw error;
    }
  }
  for (const part of parts) {
    const receipt = await transmit(part,part.index);
    if (!receipt?.id) throw new Error("Missing part receipt");
    files.push({index:part.index,id:receipt.id,name:receipt.name});
  }
  if (new Set(files.map(f=>f.id)).size !== files.length) throw new Error('Duplicate file receipt');
  // Manifest is the last file. A partial upload has no completion manifest.
  const complete = await transmit({...manifest,files},"manifest");
  if (!complete?.id || files.some(file => file.id === complete.id)) throw new Error("Invalid manifest receipt");
  if (!includeEvidence) return complete;
  const manifestHash = sha(Buffer.from(JSON.stringify({ ...manifest, files, receipt: complete })));
  return { ...complete, parts: files, manifestHash };
}

export function recoverEncryptedBackup(manifestEnvelope, partEnvelopes, key) {
  return recoverBackup(decryptBackup(manifestEnvelope,key),partEnvelopes.map(p=>decryptBackup(p,key)));
}
