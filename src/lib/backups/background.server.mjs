import {createHmac,timingSafeEqual} from "node:crypto";
import {backupConfig} from "./backup-transport.server.mjs";
import {scheduledBackup} from "./backup-cycle.server.mjs";

function signature(message,key){
  return createHmac("sha256",key).update("ma2-backup-worker-v1:"+message).digest();
}
export function approvedPhase(body,tag,key,now=Date.now()){
  if(!/^(principal|retry|alternate):[0-9]{13}$/.test(body)||!/^[0-9a-f]{64}$/.test(tag))return null;
  const [phase,time]=body.split(":");
  if(Math.abs(now-Number(time))>120000||!timingSafeEqual(Buffer.from(tag,"hex"),signature(body,key)))return null;
  return phase;
}
export async function startBackup(phase,context,db,send=fetch){
  if(process.env.MA2_BACKGROUND_BACKUP!=="enabled" || context?.deploy?.context!=="production" ||
     process.env.MA2_BACKUP_MODE!=="live") return scheduledBackup(phase,context,db);
  // A 202 acknowledges queueing only. The existing journal certifies the result.
  const {key}=backupConfig(process.env);
  const body=phase+":"+Date.now();
  const response=await send("https://martgor.shop/.netlify/functions/ma2-copy-background",{
    method:"POST",redirect:"error",body,signal:AbortSignal.timeout(5000),
    headers:{"x-ma2-proof":signature(body,key).toString("hex")}
  });
  if(response.status!==202)throw Error("Backup dispatch unavailable");
  return Response.json({queued:true});
}
