import test from "node:test";
import assert from "node:assert/strict";
import {bounds,spokenCount} from "../src/lib/planner/period.ts";
import {sendMultipartBackup} from "../src/lib/backups/backup-multipart.server.mjs";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";

test("Monday week, leap month and invalid dates",()=>{
  assert.deepEqual(bounds("2027-01-03","week"),{start:"2026-12-28",end:"2027-01-04"});
  assert.deepEqual(bounds("2028-02-29","month"),{start:"2028-02-01",end:"2028-03-01"});
  assert.equal(bounds("2026-12-31","day").end,"2027-01-01");
  assert.throws(()=>bounds("2026-02-29","day"));
  assert.equal(spokenCount(1),"Hay una tarea pendiente.");
  assert.equal(spokenCount(7),"Hay 7 tareas pendientes.");
});
test("no duplicate manifest receipt can certify a backup",async()=>{
  await assert.rejects(sendMultipartBackup({a:1},{},async()=>({id:"same"}),true),/manifest receipt/);
});
test("planner backup requires planner data on both paths",async()=>{
  const previous=process.env.MA2_PLANNER;
  try{
    process.env.MA2_PLANNER="enabled";
    const {BACKUP_TABLES,readSnapshot}=await import("../src/lib/backups/backup-snapshot.server.mjs?planner");
    const tables=Object.fromEntries(BACKUP_TABLES.map(k=>[k,[]]));
    for(const alternate of [true,false]){
      const db={rpc:(name,args)=>{
        assert.equal(name,"ma2_snapshot_planner_v1");
        assert.equal(args.use_alternate,alternate);
        return {data:tables};
      }};
      assert.deepEqual((await readSnapshot(db,alternate)).tables.ma2_planner,[]);
      delete tables.ma2_planner;
      await assert.rejects(readSnapshot(db,alternate),/scope mismatch/);
      tables.ma2_planner=[];
    }
  }finally{if(previous===undefined)delete process.env.MA2_PLANNER;else process.env.MA2_PLANNER=previous;}
});
test("order selection excludes expired providers and stock under support",async()=>{
  const source=await readFile(new URL("../src/lib/customer/order-stock-match.ts",import.meta.url),"utf8");
  const js=stripTypeScriptTypes(source).replace("@/lib/stock/master-products",new URL("../src/lib/stock/master-products.ts",import.meta.url).href);
  const {matchOrderStock}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
  const row={id:"1",businessId:null,username:"fake",password:"fake",status:"available",platform:"Demo",stockKind:"complete",accountType:"complete"};
  const pick=(extra)=>matchOrderStock("Demo",[{...row,...extra}],"2026-12-23");
  assert.equal(pick({}).id,"1");
  assert.equal(pick({providerExpiresOn:"2026-12-22"}),null);
  assert.equal(pick({supportCaseId:"pending"}),null);
});
test("receipt timeout starts only after the upload redirects",async()=>{
  const {sendBackup}=await import("../src/lib/backups/backup-transport.server.mjs");
  const timeout=AbortSignal.timeout, events=[];
  try{
    AbortSignal.timeout=ms=>{events.push(ms);return new AbortController().signal};
    await sendBackup({demo:true},{key:Buffer.alloc(32),url:"https://script.google.com"},async(_,options)=>{
      events.push(options.method);
      if(options.method==="POST")return Response.redirect("https://script.googleusercontent.com/result");
      return Response.json({ok:true,id:"demo",nombre:"MARTGOR_demo.enc.json"});
    });
    assert.deepEqual(events,[15000,"POST",10000,"GET"]);
  }finally{AbortSignal.timeout=timeout;}
});
