import { randomBytes } from "node:crypto";
import { setCookie, setResponseHeader, getCookie, deleteCookie } from "@tanstack/react-start/server";
import { requireAdminCode } from "@/lib/notify/notify.server";
import { hashToken, opsDB, readRecord } from "@/lib/workspace/operations.server";
import { proofCookie, proofOptions, sealInvitation, readInvitation } from "./invitation-proof.server";
import { customerThrottle } from "./customer.server";
import { CUSTOMER_IDENTITY_CALLBACK } from "./identity-policy";
import { mainAdminEmail } from "./main-admin.server";
import { eligibleIdentityEmail } from "./identity-policy";
import { CUSTOMER_INVITATIONS_PERMITTED } from "./invitation-release-policy";
import { invitationLink, inviteDestination } from "./invitation";
import type { InvitationAction, ActivationForm } from "./invitation.functions";

type InviteState = { paused?:boolean; link: string; expiresAt: string; phone: string };
const empty: InviteState = { link: "", expiresAt: "", phone: "" };
const table = "ma2_customer_invitations";
const digest = (token: string) => hashToken("ma2:customer-invitation:" + token);

export async function manageInvitation(input: InvitationAction): Promise<InviteState> {
  setResponseHeader("Cache-Control", "private, no-store");
  const admin = await requireAdminCode(input.code);
  if (admin.mustChangePassword) throw new Error("Actualiza tu contraseña para continuar.");
  const client = await readRecord(input.clientId);
  if (client.module !== "clients" || (client.data.shopId && client.data.shopId !== "main"))
    throw new Error("Cliente no disponible.");
  const db = opsDB();
  if (input.action === "revoke") {
    const r = await db.from(table).delete().eq("client_id", client.id);
    if (r.error) throw new Error("No se pudo cancelar la invitación.");
    return empty;
  }
  const paused = !CUSTOMER_INVITATIONS_PERMITTED || process.env.MA2_INVITATIONS!=="enabled";
  const phone = inviteDestination(client);
  if (!phone || client.version !== input.version)
    throw new Error("Actualiza la ficha y verifica el WhatsApp del cliente.");
  if (input.action === "status") {
    const r = await db
      .from(table)
      .select("expires_at")
      .eq("client_id", client.id)
      .eq("client_version", client.version)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (r.error) throw new Error("No se pudo consultar la invitación.");
    return { ...empty, paused, expiresAt: r.data?.expires_at || "" };
  }
  if (paused) return {...empty,paused:true};
  const token = randomBytes(32).toString("hex");
  const r = await db.rpc("ma2_issue_customer_invite", {
    p_client: client.id,
    p_version: client.version,
    p_digest: await digest(token),
  });
  if (r.error || !r.data)
    throw new Error("Actualiza la ficha y revisa si el cliente ya tiene acceso.");
  return { link: invitationLink(token), phone, expiresAt: String(r.data) };
}

type Result = "invalid" | "occupied" | "sent";
export async function redeemInvitation(input: ActivationForm): Promise<Result> {
  setResponseHeader("Cache-Control", "private, no-store");
  if(!CUSTOMER_INVITATIONS_PERMITTED || process.env.MA2_INVITATIONS!=="enabled")return "invalid";
  const key = await digest(input.token);
  await customerThrottle("customer-activation", key, 6);
  if (!eligibleIdentityEmail(input.email, mainAdminEmail())) return "occupied";
  const db = opsDB();
  const invitation = await db
    .from(table)
    .select("client_id,client_version")
    .eq("token_hash", key)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (invitation.error) throw new Error("No se pudo verificar la invitación.");
  if (!invitation.data) return "invalid";
  // Resolve the contact only from the invitation. Never look up history by email or phone.
  const client = await readRecord(invitation.data.client_id).catch(() => null);
  if (
    !client ||
    client.version !== invitation.data.client_version ||
    !inviteDestination(client)
  )
    return "invalid";
  await customerThrottle("customer-recovery",input.email,3);
  // The bearer link identifies the existing contact; the customer chooses the email.
  // Refuse already-claimed contacts/addresses before requesting a provider email.
  // The confirmation RPC independently enforces both unique keys under lock.
  const [existingContact, existingEmail] = await Promise.all([
    db.from("ma2_customer_accounts").select("id").eq("client_id",client.id).maybeSingle(),
    db.from("ma2_customer_accounts").select("id").is("business_id",null).eq("email",input.email).maybeSingle(),
  ]);
  if(existingContact.error||existingContact.data||existingEmail.error||existingEmail.data)return "occupied";
  const requestId=crypto.randomUUID();
  const proof = await sealInvitation(requestId, input.email, input.password);
  const pending=await db.from("ma2_activation_requests").upsert({
    client_id:client.id,token_hash:key,request_id:requestId,email:input.email,
    expires_at:new Date(Date.now()+900000).toISOString()
  },{onConflict:"client_id"});
  if(pending.error)return "invalid";
  const sent=await db.auth.signInWithOtp({email:input.email,options:{
    shouldCreateUser:true,emailRedirectTo:CUSTOMER_IDENTITY_CALLBACK+"?confirmar="+requestId
  }});
  if(sent.error)throw Error("No se pudo solicitar la verificación");
  setCookie(proofCookie, proof, proofOptions);
  return "sent";
}


// A verified mailbox is bound only to the request created by the bearer-link
// exchange. Never find a customer by the chosen email or link a different record.
export async function confirmInvitation(data:{accessToken:string;requestId:string;password?:string}) {
  setResponseHeader("Cache-Control", "private, no-store");
  if(!CUSTOMER_INVITATIONS_PERMITTED || process.env.MA2_INVITATIONS!=="enabled")throw Error("Activaciones pausadas");
  const identity=await (await import("./identity.server")).verifiedCustomerIdentity(data.accessToken,"otp");
  const db=opsDB();
  const pending=await db.from("ma2_activation_requests").select("client_id,email")
    .eq("request_id",data.requestId).eq("email",identity.email).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(pending.error || !pending.data || pending.data.email!==identity.email)
    throw Error("Este enlace venció o no coincide. Solicita otro desde tu invitación.");
  const client=await readRecord(pending.data.client_id).catch(()=>null);
  if(!client || !inviteDestination(client))
    throw Error("Este enlace venció o no coincide. Solicita otro desde tu invitación.");
  const proof=await readInvitation(getCookie(proofCookie)||"",data.requestId,identity.email);
  // In a different browser, the verified mailbox owner must supply the credential.
  if(!proof && !data.password)return {status:"password" as const};
  await customerThrottle("customer-activation-confirm",identity.email,5);
  const p=await import("./password.server");
  const salt=proof?.salt ?? p.customerSalt();
  const hash=proof?.hash ?? await p.customerHash(data.password!,salt);
  // The RPC atomically checks invitation digest, correct current contact version,
  // expiry, unique contact/email, and OTP session, then consumes the invitation.
  const activation=await db.rpc("ma2_confirm_activation",{
    p_request:data.requestId,p_email:identity.email,p_session:identity.sessionId,p_hash:hash,p_salt:salt
  });
  if(activation.error||!activation.data)throw Error("Este enlace venció o no coincide. Solicita otro desde tu invitación.");
  if(proof)deleteCookie(proofCookie,{path:"/",secure:true,httpOnly:true,sameSite:"lax"});
  return {status:"done" as const};
}
