import { randomBytes } from "node:crypto";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireAdminCode } from "@/lib/notify/notify.server";
import { hashToken, opsDB, readRecord } from "@/lib/workspace/operations.server";
import { validWhatsApp, phoneNumber } from "@/lib/workspace/model";
import { customerThrottle, customerSession, hasCustomerSessionCookie } from "./customer.server";
import { customerSalt, customerHash } from "./password.server";
import { mainAdminEmail } from "./main-admin.server";
import { eligibleIdentityEmail } from "./identity-policy";
import { invitationLink, inviteDestination } from "./invitation";
import type { InvitationAction, ActivationForm } from "./invitation.functions";

type InviteState = { link: string; expiresAt: string; phone: string };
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
    return { ...empty, expiresAt: r.data?.expires_at || "" };
  }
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

type Result = "invalid" | "occupied" | "login" | "ready";
export async function redeemInvitation(input: ActivationForm): Promise<Result> {
  setResponseHeader("Cache-Control", "private, no-store");
  const key = await digest(input.token);
  await customerThrottle("customer-activation", key, 6);
  if (!validWhatsApp(input.whatsapp)) return "invalid";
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
    inviteDestination(client) !== phoneNumber(input.whatsapp)
  )
    return "invalid";
  const salt = customerSalt();
  const r = await db.rpc("ma2_accept_customer_invite", {
    p_client: client.id,
    p_version: client.version,
    p_digest: key,
    p_email: input.email,
    p_hash: await customerHash(input.password, salt),
    p_salt: salt,
  });
  if (r.error?.code === "23505") return "occupied";
  if (r.error?.code === "P0001") return "invalid";
  if (r.error || !r.data) throw new Error("No se pudo activar tu cuenta. Intenta de nuevo.");
  // A committed activation must remain usable if starting the session fails.
  if (hasCustomerSessionCookie("ma2")) return "login";
  try {
    await customerSession(String(r.data), "ma2");
    return "ready";
  } catch {
    return "login";
  }
}
