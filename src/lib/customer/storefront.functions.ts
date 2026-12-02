import { productRequirementsSchema, requestValueSchema } from "./product-requirements";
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
  const { listPricing } = await import("./pricing.server");
  const [wallet, rows] = await Promise.all([ops.walletEntries(ctx.client.id), listPricing()]);
  const balanceCents=Math.round(ops.totals(wallet).balance*100);
  const {validWhatsApp}=await import("@/lib/workspace/model");
  const hasContact=validWhatsApp(String(ctx.client.data.whatsapp??""));
  return {role,balanceCents,hasContact,appearance:ctx.shop.appearance,products:rows.filter(r=>r.published===true&&(role==="reseller"?r.resellerCents:r.retailCents)!=null).map(r=>({key:r.key,name:r.name,kind:r.kind,months:r.months,priceCents:(role==="reseller"?r.resellerCents:r.retailCents)!,available:r.available,image:r.image||"",description:r.description||"",warrantyDays:r.warrantyDays??0,requestRequirements:r.requestRequirements??null}))};
});
export const storefrontRequest=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({key:z.string().max(240),name:z.string().trim().min(2).max(120).optional(),email:z.string().email().max(160).optional(),phone:z.string().regex(/^\+?[0-9 ()-]{10,20}$/).optional(),details:z.string().trim().max(600).default(""),values:z.record(z.string().uuid(),requestValueSchema).optional().refine(value=>!value||Object.keys(value).length<=10),requestId:z.string().uuid()}).parse(v)).handler(async({data})=>{
  const c = await import("./customer.server");
  const ctx = await c.customerContext("ma2");
  if (ctx.account.must_change) throw new Error("Actualiza tu contraseña para continuar");
  const {validWhatsApp,phoneNumber}=await import("@/lib/workspace/model");
  const role = ctx.account.price_tier === "reseller" ? "reseller" : "retail";
  const {purchaseRecordId}=await import("./purchase-identity.server");
  const {opsDB}=await import("@/lib/workspace/operations.server");
  const db=opsDB();
  const id=purchaseRecordId("public-order",data.requestId,ctx.client.id);
  const {data:product,error:lookupError}=await db.from("ma2_product_prices").select("*").eq("product_key",data.key).maybeSingle();
  if (lookupError || !product) throw new Error("Producto no disponible");
  let result: {data: boolean | null; error: {message: string} | null};
  if (product.request_requirements != null) {
    const config = productRequirementsSchema.parse(product.request_requirements);
    const { validateConfiguredRequest } = await import("./product-request.server");
    const { details, attachments } = validateConfiguredRequest(config, data.values ?? {});
    const { encryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const phone = String(ctx.client.data.whatsapp ?? "");
    const emailField = config.fields.find(field => field.type === "email");
    const activationEmail = emailField ? data.values?.[emailField.id] : undefined;
    await c.customerThrottle("store-manual", ctx.client.id, 8);
    result = await db.rpc("ma2_buy_configured_request", {
      p_id: id, p_client: ctx.client.id, p_product: data.key, p_tier: role,
      p_name: String(ctx.client.title),
      p_email: typeof activationEmail === "string" && activationEmail ? activationEmail : String(ctx.account.email),
      p_phone: validWhatsApp(phone) ? phoneNumber(phone) : null, p_details: details,
      p_attachments: attachments.length ? await encryptPayload(attachments) : null,
      p_requirements: config,
    });
  } else {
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
    result=await db.rpc("ma2_buy_on_request_with_details", {
      p_id:id,p_client:ctx.client.id,p_product:data.key,p_tier:role,
      p_name:name,p_email:email,p_phone:phoneNumber(phone),p_details:guide ? data.details : "",
    });
  }
  const {data: created, error} = result;
  if(error)throw new Error(error.message);
  if(created){
    try {
      const {loadSettings,rowToOrder,notifyOrder,withinSchedule}=await import("@/lib/notify/notify.server");
      const settings=await loadSettings();
      if(settings.enabled&&withinSchedule(settings)){
        const {data:row}=await db.from("orders").select("id,created_at,catalog_id,catalog_name,service_name,total,items,message,link,recipient,status,notified_at,notify_attempts,attended_at").eq("id",id).single();
        if(row)await notifyOrder(rowToOrder(product.request_requirements == null ? row : {...row,message:"Pedido por encargo. Consulta los datos en el panel de Martgor."}),settings,false);
      }
    }catch{ /* pedido y descuento guardados */ }
  }
  return {id};
});
