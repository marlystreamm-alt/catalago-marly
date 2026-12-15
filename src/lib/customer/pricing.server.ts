import { opsDB } from "@/lib/workspace/operations.server";
import { pricingKey, type PriceRow } from "./pricing";

import { productRequirementsSchema } from "./product-requirements";

type SavedPrice = { product_key: string; name: string; kind: string; months: number; retail_cents: number | null; reseller_cents: number | null; updated_at: string; cost_cents?:number|null; provider?:string; image?:string; description?:string; published?:boolean|null; warranty_days?:number; automatic_replacement?:boolean; request_requirements?:unknown };
export async function savedPrices(): Promise<SavedPrice[]> {
  const rows:SavedPrice[]=[];
  for(let offset=0;;offset+=500){const {data,error}=await opsDB().from("ma2_product_prices").select("*").order("product_key").range(offset,offset+499);if(error)throw new Error("No se pudieron consultar las tarifas");rows.push(...(data||[]));if((data||[]).length<500)break;}
  return rows;
}

export async function listPricing(): Promise<PriceRow[]> {
  const db=opsDB();
  const [saved, stock] = await Promise.all([savedPrices(), db.rpc("ma2_stock_available_counts")]);
  if (stock.error) throw new Error("No se pudo comprobar el inventario.");
  const rows=new Map<string,PriceRow>();
  const ensure=(key:string,name:string,kind:string,months:number)=>{if(!rows.has(key)) rows.set(key,{key,name,kind,months,retailCents:null,resellerCents:null,available:0,source:"Inventario · sin publicar",version:null,published:false});return rows.get(key)!;};
  for (const item of (stock.data || []) as {platform:string;stock_kind:string;duration_months:number;available:number}[]) {
    const {platform,stock_kind:kind,duration_months:months} = item;
    const name=platform.trim();
    const key=pricingKey(name,kind,months);
    ensure(key,name,kind,months).available+=Number(item.available);
  }
  for(const p of saved) { const row=ensure(p.product_key,p.name,p.kind,p.months);row.retailCents=p.retail_cents;row.resellerCents=p.reseller_cents;row.source="Tienda web";row.version=p.updated_at;row.costCents=p.cost_cents;row.provider=p.provider;row.image=p.image||row.image;row.description=p.description||row.description;row.published=p.published===true;row.warrantyDays=p.warranty_days||0;row.automaticReplacement=p.automatic_replacement===true;row.requestRequirements=productRequirementsSchema.safeParse(p.request_requirements).data??null; }
  return [...rows.values()].sort((a,b)=>b.available-a.available||a.name.localeCompare(b.name,"es")||a.kind.localeCompare(b.kind)||a.months-b.months);
}
