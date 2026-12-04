import { createServerFn } from "@tanstack/react-start";

export const mainPublicPlatformImages = createServerFn({ method: "GET" }).handler(async () => {
  const { opsDB } = await import("@/lib/workspace/operations.server");
  const { data, error } = await opsDB().from("ma2_product_prices")
    .select("name,kind,months,image").eq("published", true).not("retail_cents", "is", null)
    .not("image", "is", null).order("product_key");
  if (error) throw new Error("No se pudieron cargar las imágenes publicadas.");
  const images = (data ?? []) as { name: string; kind: string; months: number; image: unknown }[];
  return images.flatMap(item => typeof item.image === "string" &&
    /^(?:https:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,|\/(?!\/))/i.test(item.image)
    ? [{ ...item, image: item.image }] : []);
});
