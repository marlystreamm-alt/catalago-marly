import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { MASTER_PLANS, platformCatalogKey, platformCatalogName } from "./master-products";

const auth = z.object({code:z.string().min(4).max(200)});
const known = [...new Map([...MASTER_PLANS.map(plan=>plan.name),
  "KOCOWA","Microsoft 365","Gemini","Spotify","Apple TV+","YouTube","MUBI","Universal+","Canva",
].map(name=>[platformCatalogKey(name),platformCatalogName(name)])).entries()];

async function catalogDB(code: string) {
  await (await import("@/lib/notify/notify.server")).requireAdminCode(code);
  return (await import("@/lib/workspace/operations.server")).opsDB();
}

export const platformCatalogLoad = createServerFn({method:"POST"})
  .validator((value:unknown)=>auth.parse(value))
  .handler(async ({data}):Promise<string[]>=>{
    const db=await catalogDB(data.code);
    const rows=await db.from("notification_log").select("kind,detail").eq("channel","platform_catalog").order("kind");
    if(rows.error) throw new Error("No se pudo consultar el catálogo de plataformas.");
    const entries: {kind:string;detail:string}[] = rows.data || [];
    return [...new Map<string,string>([...known,...entries.map(row=>[row.kind,row.detail] as const)]).values()]
      .sort((a,b)=>a.localeCompare(b,"es"));
  });

export const platformCatalogAdd = createServerFn({method:"POST"})
  .validator((value:unknown)=>auth.extend({name:z.string().trim().min(2).max(100)}).parse(value))
  .handler(async ({data})=>{
    const db=await catalogDB(data.code);
    const key=platformCatalogKey(data.name);
    if(!key) throw new Error("Escribe un nombre de plataforma.");
    const existing=known.find(([id])=>id===key);
    if(existing) return existing[1];
    const {purchaseRecordId}=await import("@/lib/customer/purchase-identity.server");
    const id=purchaseRecordId("platform-catalog",key);
    const inserted=await db.from("notification_log").upsert({
      id,channel:"platform_catalog",kind:key,detail:platformCatalogName(data.name),status:"active",attempt:0,
    },{onConflict:"id",ignoreDuplicates:true});
    if(inserted.error) throw new Error("No se pudo guardar la plataforma.");
    const result=await db.from("notification_log").select("detail").eq("channel","platform_catalog").eq("id",id).single();
    if(result.error) throw new Error("No se pudo seleccionar la plataforma.");
    return String(result.data.detail);
  });
