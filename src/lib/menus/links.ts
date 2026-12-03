import type { MenuBusiness } from "./types";

type BusinessLink = Pick<MenuBusiness, "slug" | "serviceKind">;

export const commercialShopPath = (slug: string) => `/tienda/${encodeURIComponent(slug)}`;
export const publicBusinessPath = (business: BusinessLink) =>
  business.serviceKind === "store" ? commercialShopPath(business.slug) : `/${encodeURIComponent(business.slug)}`;
export const customerBusinessPath = (business: BusinessLink) =>
  publicBusinessPath(business) + (business.serviceKind === "store" ? "?vista=cuenta" : "");
export function ownerBusinessPath(business: BusinessLink, username?: string) {
  const query = new URLSearchParams({
    [business.serviceKind === "store" ? "tienda" : "catalogo"]: business.slug,
  });
  if (username) query.set("usuario", username);
  return `/acceso?${query}`;
}
