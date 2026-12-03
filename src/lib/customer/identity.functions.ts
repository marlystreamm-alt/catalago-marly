import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {CUSTOMER_IDENTITY_CALLBACK,CUSTOMER_IDENTITY_AUTH_URL,CUSTOMER_IDENTITY_PUBLIC_KEY,eligibleIdentityEmail} from "./identity-policy";
const email=z.string().trim().email().max(254).transform(v=>v.toLowerCase());
const token=z.string().min(50).max(10000);
const password=z.string().min(10,"Usa al menos 10 caracteres").max(128).refine(v=>/[a-záéíóúñ]/i.test(v)&&/\d/.test(v),"Incluye letras y números");
const ops=()=>import("@/lib/workspace/operations.server"),customer=()=>import("./customer.server");
const neutral={ok:true as const};

export const customerRequestActivation = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({ email }).parse(value))
  .handler(async ({ data }) => {
    const c = await customer();
    await c.customerThrottle("customer-activation-mail", data.email, 3);
    if (!eligibleIdentityEmail(data.email, (await import("./main-admin.server")).mainAdminEmail())) return neutral;
    const { error } = await (await ops()).opsDB().auth.signInWithOtp({
      email: data.email,
      options: { shouldCreateUser: true, emailRedirectTo: CUSTOMER_IDENTITY_CALLBACK },
    });
    if (error) throw new Error("No se pudo enviar el correo. Intenta más tarde.");
    return neutral;
  });

export const customerEmailLinkMode = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({ accessToken: token }).parse(value))
  .handler(async ({ data }) => {
    const identity = await (await import("./identity.server")).verifiedCustomerIdentity(data.accessToken, "otp");
    const result = await (await ops()).opsDB().from("ma2_customer_accounts")
      .select("activation_pending").is("business_id", null).eq("email", identity.email).maybeSingle();
    if (result.error) throw new Error("No se pudo comprobar el enlace de correo.");
    return { mode: !result.data ? "register" as const : "reset" as const, activating: !result.data || result.data.activation_pending };
  });

export const customerActivateFromLink = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({
    accessToken: token,
    password,
    name: z.string().trim().max(100),
    whatsapp: z.string().max(25),
  }).parse(value))
  .handler(async ({ data }) => {
    const identity = await (await import("./identity.server")).verifiedCustomerIdentity(data.accessToken, "otp");
    const c = await customer();
    await c.customerThrottle("customer-activation", identity.email, 8);
    const s = await ops();
    const db = s.opsDB();
    const existing = await db.from("ma2_customer_accounts").select("id")
      .is("business_id", null).eq("email", identity.email).maybeSingle();
    if (existing.error) throw new Error("No se pudo comprobar el acceso.");
    if (existing.data) throw new Error("Este correo ya tiene acceso. Entra o usa Olvidé mi contraseña.");
    const { validFullName } = await import("@/lib/workspace/model");
    const { mainClientIdForPhone, normalizedClientPhone } = await import("./remember-client.server");
    const phone = normalizedClientPhone(data.whatsapp);
    if (!phone || !validFullName(data.name)) throw new Error("Escribe tu nombre completo y un teléfono válido con lada.");
    const contacts = (await s.readRecords("clients")).filter(record =>
      !record.data.shopId || record.data.shopId === "main",
    );
    const emailMatches = contacts.filter(record => record.data.email?.trim().toLowerCase() === identity.email);
    const phoneMatches = contacts.filter(record => normalizedClientPhone(record.data.whatsapp || "") === phone);
    const match = emailMatches[0];
    if (emailMatches.length > 1 || phoneMatches.some(record => record.id !== match?.id) ||
        (match && (match.status !== "active" || (match.data.whatsapp && phoneMatches.length === 0)))) {
      throw new Error("Tu historial requiere revisión administrativa. Solicita que vinculen tu correo a tu ficha.");
    }
    const p = await import("./password.server");
    const salt = p.customerSalt();
    const payload = match ? null : await (await import("@/lib/deliveries/deliveries.server"))
      .encryptPayload({ email: identity.email, whatsapp: phone, shopId: "main" });
    const result = await db.rpc("ma2_customer_activate_email", {
      p_client: match?.id ?? await mainClientIdForPhone(phone),
      p_version: match?.version ?? null,
      p_email: identity.email,
      p_session: identity.sessionId,
      p_hash: await p.customerHash(data.password, salt),
      p_salt: salt,
      p_name: data.name,
      p_payload: payload,
    });
    if (result.error || !result.data) throw new Error("No se pudo activar. Si tu correo ya está vinculado, recupera tu acceso.");
    return neutral;
  });

export const customerRequestRecovery=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({email}).parse(v)).handler(async({data})=>{
 const c=await customer(),db=(await ops()).opsDB();
 await c.customerThrottle("customer-recovery",data.email,3);
 if(!eligibleIdentityEmail(data.email,(await import("./main-admin.server")).mainAdminEmail()))return neutral;
 const r=await db.from("ma2_customer_accounts").select("id,client_id,access_mode").eq("email",data.email).is("business_id",null).eq("active",true).eq("access_mode","normal").maybeSingle();
 if(r.error)throw Error("No se pudo solicitar el enlace. Intenta más tarde.");
 if(!r.data)return neutral;
 const record=await (await ops()).readRecord(r.data.client_id);
 if(record.module!=="clients"||record.status!=="active")return neutral;
 // Same managed email service used by the existing administrator recovery.
 const sent=await db.auth.signInWithOtp({email:data.email,options:{shouldCreateUser:true,emailRedirectTo:CUSTOMER_IDENTITY_CALLBACK}});
 // Do not disclose whether a specific address is registered or deliverable.
 if(sent.error)console.warn("Customer recovery email was not sent",sent.error.code||"provider_error");
 return neutral;
});

export const customerResetFromLink=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({accessToken:token,password}).parse(v)).handler(async({data})=>{
 const c=await customer(),identity=await (await import("./identity.server")).verifiedCustomerIdentity(data.accessToken,"otp");
 await c.customerThrottle("customer-reset",identity.email,5);
 const p=await import("./password.server"),salt=p.customerSalt();
 if(!eligibleIdentityEmail(identity.email,(await import("./main-admin.server")).mainAdminEmail()))throw Error("Solicita recuperación a MA²");
 const r=await (await ops()).opsDB().rpc("ma2_customer_reset_verified",{p_email:identity.email,p_session:identity.sessionId,p_hash:await p.customerHash(data.password,salt),p_salt:salt});
 if(r.error||!r.data)throw Error("El enlace ya se utilizó, venció o no corresponde a una cuenta de la tienda");
 // A reset invalidates the old customer sessions in the same database transaction.
 return neutral;
});

export const customerGoogleAccess=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({accessToken:token,currentPassword:z.string().max(128).optional()}).parse(v)).handler(async({data})=>{
 const c=await customer(),s=await ops(),db=s.opsDB();
 const identity=await (await import("./identity.server")).verifiedCustomerIdentity(data.accessToken,"oauth");
 if(!eligibleIdentityEmail(identity.email,(await import("./main-admin.server")).mainAdminEmail()))throw Error("Este acceso es administrado por MA²");
 await c.customerThrottle("customer-google",identity.email,10);
 const result=await db.from("ma2_customer_accounts").select("id,client_id,email,password_hash,salt,active,access_mode,identity_user_id").eq("email",identity.email).is("business_id",null).maybeSingle();
 if(result.error)throw Error("No se pudo iniciar sesión");
 const a=result.data;
 if(a&&(!a.active||a.access_mode!=="normal"||(a.identity_user_id&&a.identity_user_id!==identity.subject)))throw Error("Esta cuenta no admite acceso con Google");
 if(a){const record=await s.readRecord(a.client_id);if(record.module!=="clients"||record.status!=="active")throw Error("Tu acceso está suspendido");}
 if(a&&!a.identity_user_id&&!data.currentPassword)return {status:"link" as const,email:identity.email};
 if(!a)throw Error("Para activar tu cuenta, regístrate con tu correo electrónico.");
 const p=await import("./password.server");
 if(!a.identity_user_id&&!(await p.customerMatches(data.currentPassword||"",a.salt,a.password_hash)))throw Error("La contraseña no es correcta. Puedes restablecerla por correo.");
 const r=await db.rpc("ma2_customer_google_verified",{p_email:identity.email,p_subject:identity.subject,p_session:identity.sessionId,p_current_hash:a.identity_user_id?null:a.password_hash,p_name:null,p_hash:"",p_salt:"",p_payload:""});
 if(r.error||!r.data)throw Error("No se pudo completar el acceso. Vuelve a iniciar sesión con Google.");
 await c.customerSession(String(r.data));return {status:"ok" as const};
});

// Public status only; no credentials are config exposed to the browser.
export const customerIdentityOptions=createServerFn({method:"GET"}).handler(async()=>{
 try{
  const url=CUSTOMER_IDENTITY_AUTH_URL,key=CUSTOMER_IDENTITY_PUBLIC_KEY;
  const res=await fetch(`${url}/auth/v1/settings`,{headers:{apikey:key},signal:AbortSignal.timeout(5000)});
  const config=res.ok?await res.json():null;
  return {google:config?.external?.google===true,email:config?.external?.email===true};
 }catch{return {google:false,email:false};}
});
