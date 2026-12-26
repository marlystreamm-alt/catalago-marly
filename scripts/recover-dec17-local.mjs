// Run offline in a trusted environment. No database connection, writes or user data in logs.
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {decryptBackup} from '../src/lib/backups/backup-crypto.server.mjs';
import {recoverEncryptedBackup} from '../src/lib/backups/backup-multipart.server.mjs';
import {checkedManifest,verifiedBackupCounts} from '../src/lib/backups/backup-verification.server.mjs';
const fingerprint='1003ba54d9870a1a91f5c37c74f2d5429282fa6cb618dd0ee2d0cfdb6f28fca1';
try {
 const root=process.argv[2];
 const name=(await readdir(root)).find(n=>n.startsWith('MARTGOR_2026-12-17')&&n.includes('_6351937')&&n.endsWith('_mof4.enc.json'));
 const bytes=await readFile(join(root,name));
 if(createHash('sha256').update(bytes).digest('hex')!==fingerprint)throw Error();
 console.log('Manifiesto del 17 identificado');
 const key=Buffer.from(process.env.MA2_BACKUP_ENCRYPTION_KEY||'','base64');
 if(key.length!==32){console.error('Se requiere la clave de recuperación local');process.exit(2);}
 try{
  const envelope=JSON.parse(bytes.toString());
  const files=checkedManifest(decryptBackup(envelope,key),4);
  if(files.length!==4)throw Error();
  const parts=[];
  for(const file of files)parts.push(JSON.parse(await readFile(join(root,file.name),'utf8')));
  const result=recoverEncryptedBackup(envelope,parts,key);
  const counts=verifiedBackupCounts(result);
  if(!result.createdAt.startsWith('2026-12-17'))throw Error();
  console.log('Recuperación en memoria confirmada',counts);
 }finally{key.fill(0)}
}catch{console.error('No se pudo confirmar la integridad de la copia. No se escribieron registros.');process.exitCode=1}
