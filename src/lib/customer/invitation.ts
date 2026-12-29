import { phoneNumber, validWhatsApp, type OpsRecord } from "../workspace/model.ts";

export const activationPath = "/activar-cuenta";
export const validInvite = (value: string) => /^[a-f0-9]{64}$/.test(value);

export function invitationToken(fragment: string) {
  const value = new URLSearchParams(fragment.replace(/^#/, "")).get("invitacion") || "";
  return validInvite(value) ? value : "";
}

export function invitationLink(token: string, appOrigin: string) {
  if (!validInvite(token)) throw new Error("Invitación no disponible");
  // Keep the opaque secret out of HTTP request paths and server access logs.
  return new URL(appOrigin).origin + activationPath + "#invitacion=" + token;
}

export function invitationText(link: string) {
  return [
    "¡Hola! Te invito a activar tu cuenta de MA² Connect.",
    "Abre el enlace, escribe tu correo personal, elige tu contraseña, responde en este chat con el mensaje generado y confirma tu correo. Nunca envíes una solicitud que no hayas generado tú. Conservarás tu saldo y las compras vinculadas a tu ficha.",
    "Este enlace es personal, funciona una sola vez y vence en 24 horas. No lo compartas.",
    link,
  ].join("\n\n");
}

export function inviteDestination(client: Pick<OpsRecord, "module" | "status" | "data">) {
  if (
    client.module !== "clients" ||
    client.status !== "active" ||
    (client.data.shopId && client.data.shopId !== "main")
  )
    return "";
  const phone = client.data.whatsapp || "";
  return validWhatsApp(phone) ? phoneNumber(phone) : "";
}
