import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {approvedPhase,startBackup} from "../src/lib/backups/background.server.mjs";

test("launch: worker dispatch is production-only, short-lived and bound to the phase",async()=>{
  const key=randomBytes(32), original={...process.env};
  try{
    Object.assign(process.env,{MA2_BACKGROUND_BACKUP:"enabled",MA2_BACKUP_MODE:"live",
      MA2_BACKUP_ENCRYPTION_KEY:key.toString("base64"),MA2_BACKUP_AUTH_TOKEN:randomBytes(32).toString("hex"),
      MA2_BACKUP_WEBHOOK_URL:"https://script.google.com/macros/s/test/exec"});
    const off=await startBackup("principal",{deploy:{context:"deploy-preview"}},null,()=>assert.fail());
    assert.equal((await off.json()).disabled,true);
    const sent=await startBackup("retry",{deploy:{context:"production"}},null,async(url,o)=>{
      const proof=o.headers["x-ma2-proof"];
      assert.equal(approvedPhase(o.body,proof,key),"retry");
      assert.equal(approvedPhase(o.body,proof,key,Date.now()+121000),null);
      assert.equal(approvedPhase(o.body.replace("retry","principal"),proof,key),null);
      assert.equal(approvedPhase(o.body,proof,randomBytes(32)),null);
      assert.equal(o.redirect,"error");
      return new Response(null,{status:202});
    });
    assert.deepEqual(await sent.json(),{queued:true});
  }finally{
    for(const k of Object.keys(process.env))if(!(k in original))delete process.env[k];
    Object.assign(process.env,original);
  }
});
