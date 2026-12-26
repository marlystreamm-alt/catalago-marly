// Call ma2ReadBackup_(datos, secreto) for the scoped operation before the
// existing upload authentication. Leave the upload and retention paths intact.
function ma2ReadBackup_(data, secret) {
  const idPattern = /^[A-Za-z0-9_-]{10,128}$/;
  const filename = /^MARTGOR_\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})_(m|p\d{1,2})of([1-9]\d?)\.enc\.json$/;
  const actions = ['start', 'part', 'finish'];
  const { action, manifest, lease, file, ts, mac } = data;
  const failed = () => respuesta({ok:false});
  if (!/^[a-f0-9]{64}$/.test(secret) || !actions.includes(action) ||
      typeof manifest !== 'string' || !idPattern.test(manifest) ||
      typeof lease !== 'string' || !/^[a-f0-9]{32}$/.test(lease) ||
      typeof file !== 'string' || (action === 'part' ? !idPattern.test(file) : file !== '') ||
      !Number.isSafeInteger(ts) || Math.abs(Date.now() - ts) > 30000 ||
      typeof mac !== 'string' || !/^[a-f0-9]{64}$/.test(mac)) return failed();

  const message = JSON.stringify(['ma2-drive-read-v1', action, manifest, lease, file, ts]);
  const expected = Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8)
    .map(byte => ((byte + 256) % 256).toString(16).padStart(2, '0')).join('');
  let mismatch = 0;
  for (let i = 0; i < 64; i++) mismatch |= mac.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch) return failed();

  const properties = PropertiesService.getScriptProperties();
  const leaseProperty = 'MA2_BACKUP_VERIFICATION_LEASE_V1';
  const getLease = () => JSON.parse(properties.getProperty(leaseProperty) || 'null');
  const folderId = ma2BackupFolderId_();
  function findBackup(id, maxSize) {
    const candidate = DriveApp.getFileById(id);
    if (candidate.isTrashed() || candidate.getDescription() !== 'martgor-encrypted-backup-batch-v1' ||
        candidate.getSize() < 1 || candidate.getSize() > maxSize) return null;
    const parents = candidate.getParents();
    while (parents.hasNext()) if (parents.next().getId() === folderId) return candidate;
    return null;
  }
  function ciphertext(candidate) {
    return JSON.parse(candidate.getBlob().getDataAsString('UTF-8'));
  }

  try {
    if (action === 'part') {
      const active = getLease();
      if (!active || active.lease !== lease || active.manifest !== manifest || active.until < Date.now()) return failed();
      const candidate = findBackup(file, 10000512);
      const match = candidate && filename.exec(candidate.getName());
      if (!match || match[1] !== active.batch || match[2] === 'm' || Number(match[3]) !== active.total) return failed();
      return respuesta({ok:true, envelope:ciphertext(candidate)});
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(500)) return respuesta({ok:false,busy:true});
    try {
      const existing = getLease();
      if (action === 'finish') {
        if (existing && existing.lease === lease && existing.manifest === manifest && existing.batch) {
          properties.setProperty(leaseProperty, JSON.stringify({manifest, until:Date.now() + 35000}));
        }
        return respuesta({ok:true});
      }
      if (existing && existing.until > Date.now() && (existing.batch || existing.manifest === manifest)) {
        return respuesta({ok:false,busy:true});
      }
      const candidate = findBackup(manifest, 65536);
      const match = candidate && filename.exec(candidate.getName());
      if (!match || match[2] !== 'm' || Number(match[3]) > 16) return failed();
      const envelope = ciphertext(candidate);
      properties.setProperty(leaseProperty, JSON.stringify({
        manifest, lease, batch:match[1], total:Number(match[3]), until:Date.now() + 90000
      }));
      return respuesta({ok:true, envelope, batch:match[1], total:Number(match[3])});
    } finally {
      lock.releaseLock();
    }
  } catch (_) {
    return failed();
  }
}
