// Only the public static guide artwork. Downloads keep the original PNG.
import sharp from 'sharp';
import {readdir, mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const input='public/guias-ma2', output='src/generated-guides';
await mkdir(output,{recursive:true});
let original=0,preview=0,count=0;
for(const name of (await readdir(input)).sort()){
  if(!/^[a-z0-9-]+\.png$/.test(name)||name==='netflix-contrasena.png')continue;
  const png=await readFile(join(input,name));
  const webp=await sharp(png).webp({quality:88,smartSubsample:true,effort:3}).toBuffer();
  await writeFile(join(output,name.replace(/\.png$/,'.webp')),webp);
  original+=png.length;preview+=webp.length;count++;
}
console.log('Guías públicas (bytes)',{count,original,preview});
