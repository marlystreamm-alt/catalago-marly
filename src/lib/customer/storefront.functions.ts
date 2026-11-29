import { requestGuide, serviceSection } from "./service-request";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function tier(){
  const ctx=await (await import("./customer.server")).customerContext("ma2");
  if(ctx.account.must_change)throw new Error("Actualiza tu contraseña para continuar");
  return ctx;
}
export const storefrontLoad=createServerFn({method:"POST"}).handler(async()=>{
  const ctx=await tier();
  const role=ctx.account.price_tier==="reseller"?"reseller":"retail";
  const ops=await import("@/lib/workspace/operations.server");
  const balanceCents=Math.round(ops.totals(await ops.walletEntries(ctx.client.id)).balance*100);
  const rows=await (await import("./pricing.server")).listPricing();
  const shop=await (await import("./customer.server")).customerShop("ma2");
  const {validWhatsApp}=await import("@/lib/workspace/model");
  const hasContact=validWhatsApp(String(ctx.client.data.whatsapp??""));
  return {role,balanceCents,hasContact,appearance:shop.appearance,products:rows.filter(r=>r.published===true&&(role==="reseller"?r.resellerCents:r.retailCents)!=null).map(r=>({key:r.key,name:r.name,kind:r.kind,months:r.months,priceCents:(role==="reseller"?r.resellerCents:r.retailCents)!,available:r.available,image:r.image||"",description:r.description||"",warrantyDays:r.warrantyDays??0}))};
});
export const storefrontRequest=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({key:z.string().max(240),name:z.string().trim().min(2).max(120).optional(),email:z.string().email().max(160).optional(),phone:z.string().regex(/^\+?[0-9 ()-]{10,20}$/).optional(),details:z.string().trim().max(600).default(""),requestId:z.string().uuid()}).parse(v)).handler(async({data})=>{
  const c = await import("./customer.server");
  const ctx = await c.customerContext("ma2");
  if (ctx.account.must_change) throw new Error("Actualiza tu contraseña para continuar");
  const {validWhatsApp,phoneNumber}=await import("@/lib/workspace/model");
  const role = ctx.account.price_tier === "reseller" ? "reseller" : "retail";
  const {purchaseRecordId}=await import("./purchase-identity.server");
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const db=opsDB();
  const id=purchaseRecordId("public-order",data.requestId,ctx.client.id);
  const {data:product,error:lookupError}=await db.from("ma2_product_prices").select("name,kind").eq("product_key",data.key).maybeSingle();
  if (lookupError || !product) throw new Error("Producto no disponible");
  const streaming=product.kind==="profile"||product.kind==="complete";
  const acta=product.kind==="catalog-request-tramites"&&serviceSection(product.name,product.kind)==="actas";
  const phone=data.phone??(acta?String(ctx.client.data.whatsapp??""):"");
  if(!validWhatsApp(phone))throw new Error("Escribe un WhatsApp válido con lada");
  await c.customerThrottle("store-manual",phone.replace(/\D/g,""),8);
  const name=streaming||acta?String(ctx.client.title):data.name;
  if(!name)throw new Error("Escribe el nombre del titular.");
  const email=product.kind==="catalog-request-tramites"||streaming?String(ctx.account.email):data.email;
  if(!email)throw new Error("Escribe el correo electrónico para activar el servicio.");
  const guide=requestGuide(product.name);
  if (guide && !data.details) throw new Error("Escribe los datos necesarios para solicitar el trámite.");
  const {data:created,error}=await db.rpc("ma2_buy_on_request_with_details", {
    p_id:id,p_client:ctx.client.id,p_product:data.key,p_tier:role,
    p_name:name,p_email:email,p_phone:phoneNumber(phone),p_details:guide ? data.details : "",
  });
  if(error)throw new Error(error.message);
  if(created){
    try {
      const {loadSettings,rowToOrder,notifyOrder,withinSchedule}=await import("@/lib/notify/notify.server");
      const settings=await loadSettings();
      if(settings.enabled&&withinSchedule(settings)){
        const {data:row}=await db.from("orders").select("*").eq("id",id).single();
        if(row)await notifyOrder(rowToOrder(row as Record<string,unknown>),settings,false);
      }
    }catch{ /* pedido y descuento guardados */ }
  }
  return {id};
});
