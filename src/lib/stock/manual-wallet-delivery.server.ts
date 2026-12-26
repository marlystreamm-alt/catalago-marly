import { stockCredentialsText, stockDeliveryAccess } from "./delivery-panel";
import { businessToday, customerExpiryAtDelivery } from "./duration";
import type { DeliveryAttachment, ProtectedDeliveryPrivate } from "@/lib/deliveries/types";
import type { StockSalePaymentMethod } from "@/lib/workspace/finance";
type Input={clientMonths?:number;receipt?:{kind:"new";account:string}|{kind:"existing";moveId:string};deferDocument?:boolean;requestId:string;itemId:string;clientId?:string;clientName:string;clientWhatsapp:string;clientEmail?:string;acceptIncomplete?:boolean;stockExpiresOn:string|null;salePrice:number;paymentMethod?:StockSalePaymentMethod;accessPassword:string;expiresAt:string;maxViews:number|null;notes:string;attachment:DeliveryAttachment|null;images:string[]};

/** One transaction reserves stock and saves the delivery and client history. */
export async function deliverManualWithWallet(input:Input){
 const ops=await import("@/lib/workspace/operations.server"),ds=await import("@/lib/deliveries/deliveries.server");
 const cents=Math.round(input.salePrice*100);
 if(cents<0||cents>100000000||Math.abs(input.salePrice*100-cents)>1e-6)throw new Error("Indica un precio de venta válido.");
 const {validFullName,validClientEmail}=await import("@/lib/workspace/model");
 const email=input.clientEmail?.trim().toLowerCase()||"";
 if(email&&!validClientEmail(email))throw new Error("Revisa el correo electrónico del cliente.");
 if(!validFullName(input.clientName)&&!input.acceptIncomplete)throw new Error("Confirma que deseas guardar con los datos disponibles.");
 const clientId=input.clientId||(await (await import("@/lib/customer/remember-client.server")).rememberOrderClient(input.clientName.trim()||input.clientWhatsapp,input.clientWhatsapp,email));
 if(!clientId)throw new Error("Selecciona un cliente o registra su nombre y WhatsApp válido.");
 let client=await ops.readRecord(clientId);
 if(client.module!=="clients"||client.status!=="active"||(client.data.shopId&&client.data.shopId!=="main"))throw new Error("Cliente no disponible");
 const {normalizedClientPhone}=await import("@/lib/customer/remember-client.server");
 if(!normalizedClientPhone(client.data.whatsapp||""))throw new Error("Actualiza el WhatsApp del cliente antes de entregar.");
 if(normalizedClientPhone(client.data.whatsapp)!==normalizedClientPhone(input.clientWhatsapp))throw new Error("El WhatsApp no coincide con el cliente seleccionado.");
 const name=validFullName(client.title)&&!validFullName(input.clientName)?client.title:input.clientName.trim()||client.title;
 const savedEmail=email||client.data.email||"";
 if((client.data.email||"")!==savedEmail||client.title!==name){
   client=await ops.changeRecord(client,{title:name,data:{...client.data,email:savedEmail}});
 }
 const row=await ops.opsDB().from("stock_items").select("*").eq("id",input.itemId).is("business_id",null).maybeSingle();
 if(row.error || !row.data)throw new Error("Registro no encontrado");
 const item=await (await import("./stock.server")).rowToStock(row.data);
 const saved=async()=>{
   const record=await ops.readRecord(input.requestId);
   if(record.module!=="requests"||record.data.clientId!==clientId||record.data.manualStockId!==item.id||Number(record.data.amount)!==cents/100)throw new Error("La referencia ya fue utilizada.");
   if(input.clientMonths && item.customerDurationMonths && item.customerDurationMonths!==input.clientMonths)
     throw new Error("La entrega ya se registró con otra duración.");
   if(cents > 0 && input.paymentMethod && record.data.stockSalePaymentMethod !== input.paymentMethod) {
     throw new Error("La entrega ya se registró con otra forma de pago. Consulta el folio en Finanzas.");
   }
   const row=await ds.getDeliveryRow(input.requestId);
   if(!row)throw new Error("Entrega registrada; consulta el historial del cliente.");
   const payload=await ds.decryptPayload<ProtectedDeliveryPrivate>(String(row.detail));
   return {id:input.requestId,token:payload.token,client:client.title,whatsapp:payload.whatsapp||"",platform:item.platform,clientReference:client.clientReference||"",
     shareText:payload.status==="revoked" ? "" : stockCredentialsText({ ...item,
       username:payload.username || (item.platform.toLowerCase().includes("microsoft") ? payload.link : "") || "",
       password:payload.password,
     })};
 };
 if(item.relatedOrderId===input.requestId&&item.protectedDeliveryId===input.requestId)return saved();
 if(item.status!=="available")throw new Error("La cuenta ya no está disponible.");
 const today=businessToday(),expiry=customerExpiryAtDelivery(today,input.clientMonths||item.durationMonths||1,input.stockExpiresOn);
 if (item.providerExpiresOn && item.providerExpiresOn < today) throw new Error("La vigencia del proveedor ya terminó.");
 if(Date.parse(input.expiresAt)<=Date.now())throw new Error("Revisa las fechas de vigencia.");
 if(input.accessPassword&&input.accessPassword.length<4)throw new Error("La contraseña de protección debe tener al menos cuatro caracteres.");
 const now=new Date().toISOString(),phone=client.data.whatsapp||"",token=ds.randomToken();
 const document:ProtectedDeliveryPrivate={id:input.requestId,createdAt:now,updatedAt:now,platform:item.platform,client:client.title,whatsapp:phone,...stockDeliveryAccess(item, client.priceTier),accessPassword:input.accessPassword,protectedWithPassword:Boolean(input.accessPassword),notes:[item.profilePin?`Perfil / PIN: ${item.profilePin}`:"",input.notes||item.notes].filter(Boolean).join("\n"),images:input.images,attachment:input.attachment,imageCount:input.images.length,expiresAt:input.expiresAt,maxViews:input.maxViews,viewCount:0,lastViewedAt:null,status:input.deferDocument?"suspended":"active",pendingSetup:input.deferDocument,token,history:[{at:now,kind:"created",detail:"Entrega manual"}]};
 const url=`https://martgor.shop/e/${input.requestId}?t=${encodeURIComponent(token)}`;
 const payload=await ds.encryptPayload({clientId,platform:item.platform,amount:String(cents/100),deliveryUrl:input.deferDocument?"":url,reply:"Entrega manual",manualStockId:item.id,clientReference:client.clientReference||"",
   ...(cents > 0 && input.paymentMethod ? { stockSalePaymentMethod: input.paymentMethod } : {}),
 });
 const args={p_request:input.requestId,p_client:clientId,p_client_version:client.version,p_stock:item.id,p_stock_version:item.updatedAt,p_name:client.title,p_phone:phone,p_cents:cents,p_expiry:expiry,p_title:item.platform,p_payload:payload,p_document:await ds.encryptPayload(document)};
 const {error}=input.receipt || input.clientMonths
   ? await ops.opsDB().rpc("ma2_manual_delivery_with_receipt",{
      ...args,p_account:input.receipt?.kind==="new"?input.receipt.account:null,
      p_move:input.receipt?.kind==="existing"?input.receipt.moveId:null,p_months:input.clientMonths || null,
    })
   : await ops.opsDB().rpc("ma2_manual_wallet_delivery",args);
 if(error)throw new Error(error.message||"No se pudo completar la entrega.");
 return saved();
}
