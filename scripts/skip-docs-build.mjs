// Netlify ignore: exit 0 skips the build. Uncertain comparisons must always build.
import {execFileSync} from 'node:child_process';
const {CACHED_COMMIT:base, COMMIT_REF:head}=process.env;
process.exitCode=1;
if([base,head].every(s=>/^[a-f0-9]{40}$/.test(s??''))&&base!==head){
  try {
    const changes=execFileSync('git',['diff','--no-renames','--name-only','-z',base,head,'--'],
      {encoding:'utf8',stdio:['ignore','pipe','ignore']}).split('\0').filter(Boolean);
    if(changes.length&&changes.every(file=>file==='AGENTS.md'||file==='README.md'||/^docs\/operacion\/[\w.-]+\.md$/.test(file)))process.exitCode=0;
  } catch { /* build normally */ }
}
