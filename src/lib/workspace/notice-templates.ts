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
