import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { noticeKinds } from "./notice-templates";

const auth = z.object({ credential: z.string().min(4).max(500), portal: z.enum(["main", "shop"]) });

async function authorized(input: z.infer<typeof auth>) {
  let scope = "main";
  if (input.portal === "shop") {
    const { requireOwnerCtx } = await import("@/lib/menus/menus.server");
    const { business, kind } = await requireOwnerCtx(input.credential);
    if (kind !== "dueno" || business.accessTemp || business.slug === "ma2" || !business.features.notices) {
      throw new Error("Solo el propietario puede configurar los mensajes de su tienda.");
    }
    scope = business.id;
  } else {
    const { requireAdminCode } = await import("@/lib/notify/notify.server");
    await requireAdminCode(input.credential);
  }
  const { opsDB } = await import("./operations.server");
  return { db: opsDB(), channel: "martgor_notice_templates:" + scope };
}

export const noticeTemplatesLoad = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.parse(input))
  .handler(async ({ data }) => {
    const { db, channel } = await authorized(data);
    const { decryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const settings: Record<string, string> = {};
    await Promise.all(noticeKinds.map(async ([kind]) => {
      const result = await db.from("notification_log").select("detail")
        .eq("channel", channel).eq("kind", kind)
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .limit(1).maybeSingle();
      if (result.error) throw new Error("No se pudieron cargar las plantillas.");
      if (result.data) {
        const saved = await decryptPayload<{ text: string }>(String(result.data.detail));
        settings[kind] = saved.text;
      }
    }));
    return settings;
  });

export const noticeTemplateSave = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.extend({
    kind: z.enum(["upcoming", "expired", "renewed", "custom"]),
    text: z.string().trim().min(1).max(2000),
  }).parse(input))
  .handler(async ({ data }) => {
    const { db, channel } = await authorized(data);
    const { encryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const result = await db.from("notification_log").insert({
      channel, kind: data.kind, detail: await encryptPayload({ text: data.text }),
      status: "active", attempt: 0,
    });
    if (result.error) throw new Error("No se pudo guardar la plantilla.");
    return { text: data.text };
  });
