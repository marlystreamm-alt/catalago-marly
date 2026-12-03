import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(4).max(1000);
const admin = z.union([z.object({ code: token }), z.object({ ownerToken: token })]);
const image = z.string().max(1_800_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
const help = z.object({
  visible: z.boolean(),
  image: z.union([image, z.literal("")]),
  imageAlt: z.string().trim().min(1).max(200),
  instructions: z.string().trim().min(1).max(2000),
  steps: z.string().trim().min(1).max(3000),
  warning: z.string().trim().min(1).max(3000),
});

async function editorScope(auth: z.infer<typeof admin>) {
  if ("code" in auth) {
    await (await import("@/lib/notify/notify.server")).requireAdminCode(auth.code);
    return "main";
  }
  const { business, kind } = await (await import("@/lib/menus/menus.server")).requireOwnerCtx(auth.ownerToken);
  if (kind !== "dueno" || business.accessTemp || business.serviceKind !== "store" ||
      business.slug === "ma2" || !business.features.customer_portal || !business.features.customer_support) {
    throw new Error("Solo el propietario autorizado puede editar la ayuda de su tienda.");
  }
  return business.id;
}

export const reportVisualHelpEditorLoad = createServerFn({ method: "POST" })
  .validator((input: unknown) => admin.parse(input))
  .handler(async ({ data }) => {
    const scope = await editorScope(data);
    return (await import("./visual-help.server")).loadReportVisualHelp(scope);
  });

export const reportVisualHelpEditorSave = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ auth: admin, help }).parse(input))
  .handler(async ({ data }) => {
    const scope = await editorScope(data.auth);
    return (await import("./visual-help.server")).saveReportVisualHelp(scope, data.help);
  });

export const reportVisualHelpForCustomer = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ slug: z.string().trim().min(1).max(150) }).parse(input))
  .handler(async ({ data }) => {
    const { shop } = await (await import("@/lib/customer/customer.server")).customerContext(data.slug);
    if (shop.features && !shop.features.reports) throw new Error("Reportes no está autorizado en esta tienda.");
    const saved = await (await import("./visual-help.server")).loadReportVisualHelp(shop.id || "main");
    return saved.visible ? saved : { ...saved, image: "" };
  });
