export const CUSTOMER_IDENTITY_CALLBACK="https://martgor.shop/recuperar-acceso";
// Public project configuration, never service credentials.
export const CUSTOMER_IDENTITY_AUTH_URL="https://dqynxsayqpwhjtfuonyd.supabase.co";
export const CUSTOMER_IDENTITY_PUBLIC_KEY="sb_publishable_jTnGvywiZOOCaZd_JNZ-6w_pa-SIi7j";
export const normalizedIdentityEmail=(value:string)=>value.trim().toLowerCase();
export const isCyberdocLogin=(email:string)=>/^cyberdoc[0-9]+@martgor\.shop$/i.test(email.trim());
export const GENERATED_ACCESS_WORDS=["luna","nube","sol","rosa","cielo","menta","mar","flor","rio","lago","perla","brisa","olivo","arena","coral","miel"] as const;
export const isGeneratedAccessEmail=(email:string)=>new RegExp("^("+GENERATED_ACCESS_WORDS.join("|")+")[0-9]{3}@martgor\\.shop$","i").test(email.trim());
export const isManagedAccessEmail=(email:string)=>isCyberdocLogin(email)||isGeneratedAccessEmail(email);
export function eligibleIdentityEmail(email:string,adminEmail:string){
 const normalized=normalizedIdentityEmail(email);
 return Boolean(normalized&&normalized!==normalizedIdentityEmail(adminEmail)&&!isManagedAccessEmail(normalized));
}
export function freshIdentityProof(claims:Record<string,unknown>,method:"otp"|"oauth",now=Math.floor(Date.now()/1000)){
 const sid=claims.session_id;
 if(typeof sid!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid))return null;
 const amr=Array.isArray(claims.amr)?claims.amr:[];
 const permitted=method==="otp"?["otp","magiclink"]:["oauth"];
 return amr.some(a=>a&&typeof a==="object"&&permitted.includes(a.method)&&typeof a.timestamp==="number"&&a.timestamp<=now+30&&now-a.timestamp<=900)?sid:null;
}

export function recoverySearch(s: Record<string,unknown>) {
 return {modo:s.modo==="google"?"google" as const:"email" as const,
  confirmar:s.confirmar===undefined?undefined:typeof s.confirmar==="string"?s.confirmar:"invalid"};
}
export const validConfirmationId=(value:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
