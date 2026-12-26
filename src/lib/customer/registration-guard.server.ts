import { readRecords } from "@/lib/workspace/operations.server";
import {phoneNumber} from "@/lib/workspace/model";
export async function requireNewMainContact(email:string,whatsapp:string){
 const normalized=email.trim().toLowerCase(),phone=phoneNumber(whatsapp);
 const contacts=await readRecords("clients");
 if(contacts.some(c=>(!c.data.shopId||c.data.shopId==="main")&&
   (String(c.data.email||"").trim().toLowerCase()===normalized||(phone&&phoneNumber(c.data.whatsapp||"")===phone))))
  throw Error("Si ya tienes una ficha de cliente, solicita tu enlace personal a MA² para conservar tus compras y saldo.");
}
