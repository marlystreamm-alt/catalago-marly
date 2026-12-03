export const noticeTemplateKey = "martgor_notice_templates";

export function renderNoticeTemplate(template: string, details: { client?: string; service: string; expiry?: string }) {
  return template
    .replaceAll("{cliente}", details.client || "cliente")
    .replaceAll("{servicio}", details.service)
    .replaceAll("{vencimiento}", details.expiry || "fecha por confirmar");
}

export function readNoticeTemplates(value: string | null): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(value || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([key, text]) =>
      ["upcoming", "expired", "renewed", "custom"].includes(key) && typeof text === "string" && text.trim().length > 0
    ));
  } catch {
    return {};
  }
}

export const noticeKinds = [
  ["upcoming", "Próximo vencimiento"],
  ["expired", "Servicio vencido"],
  ["renewed", "Confirmación de renovación"],
  ["custom", "Mensaje personalizado"],
] as const;
export type NoticeKind = typeof noticeKinds[number][0];

export const defaultNoticeTemplates: Record<NoticeKind, string> = {
  upcoming: "Hola, {cliente}. Te aviso que tu servicio de {servicio} vence el {vencimiento}. ¿Te gustaría renovar?",
  expired: "Hola, {cliente}. Tu servicio de {servicio} venció el {vencimiento}. Si quieres renovar, avísame.",
  renewed: "Hola, {cliente}. Te confirmo la renovación de tu servicio de {servicio}. Tu nueva vigencia es hasta el {vencimiento}.",
  custom: "Hola, {cliente}. Te escribo sobre tu servicio de {servicio}.",
};
