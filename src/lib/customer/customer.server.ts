import { commercialPilotsPaused, isCommercialPilot } from "@/lib/menus/pilot";
import { getCookie, setCookie, deleteCookie, getRequestHeader } from "@tanstack/react-start/server";
import { opsDB, hashToken, readRecord, readRecords } from "@/lib/workspace/operations.server";
import { CUSTOMER_RECORD_MODULES } from "@/lib/workspace/model";
const COOKIE = "ma2_customer_session";
const customerCookie = (slug = "ma2") => slug === "ma2" ? COOKIE : `${COOKIE}_${slug}`;

function setCustomerCookie(name: string, token: string, maxAge: number) {
  setCookie(name, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}
export async function customerShop(slug: string) {
  if (slug === "ma2") {
    const cfg = (await readRecords("config", { status: "active", limit: 1 }))[0];
    const support = [cfg?.data.whatsapp, "528443852364"].find(value => {
      const digits = String(value || "").replace(/\D/g, "");
      return digits.length >= 10 && !["5500000000", "525500000000", "5215500000000"].includes(digits);
    });
    const {normalizeAppearance}=await import("@/lib/appearance/theme");
    let raw:unknown={};try{raw=JSON.parse(cfg?.data.storeAppearance||"{}");}catch{}
    const appearance=normalizeAppearance(raw);
    return {
      id: null as string | null,
      slug: "ma2",
      name: "MA² · Tienda web",
      whatsapp: String(support || "528443852364"),
      logoUrl: appearance.logoImage,
      appearance,
      features: null,
    };
  }
  const { data, error } = await opsDB()
    .from("menu_businesses")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !data) throw new Error("Tienda no disponible");
  const { rowToBusiness } = await import("@/lib/menus/menus.server");
  const b = rowToBusiness(data),
    today = (await import("@/lib/stock/duration")).businessToday();
  const end = b.expiresOn ? new Date(b.expiresOn + "T12:00:00Z") : null;
  if (end) end.setUTCDate(end.getUTCDate() + Math.max(0, b.graceDays || 0));
  if (
    (commercialPilotsPaused && isCommercialPilot(b.slug)) ||
    !b.active ||
    b.accessSuspended ||
    !b.features.customer_portal ||
    (b.serviceKind && b.serviceKind !== "store") ||
    (end && end.toISOString().slice(0, 10) < today)
  )
    throw new Error("Tienda no disponible. Contacta al negocio.");
  return {
    id: b.id as string | null,
    slug: b.slug,
    name: b.name,
    whatsapp: b.features.show_whatsapp && !isCommercialPilot(b.slug) ? b.whatsapp : "",
    logoUrl: b.logoUrl,
    appearance: b.appearance || {},
    features: { stock:b.features.stock_manager, reports:b.features.customer_support, requests:b.features.customer_requests, catalog:b.features.catalog_module, paymentMethods:b.features.payment_methods && !isCommercialPilot(b.slug) },
  };
}
export async function customerThrottle(kind: string, key: string, max: number) {
  const ip = getRequestHeader("x-nf-client-connection-ip") || "shared";
  for (const [value, limit] of [
    [`${kind}:ip:${ip}`, max * 3],
    [`${kind}:key:${key}`, max],
  ] as const) {
    const r = await opsDB().rpc("ma2_customer_limit", {
      p_key: await hashToken(value),
      p_max: limit,
      p_seconds: 900,
    });
    if (r.error || !r.data) throw new Error("Demasiados intentos. Espera 15 minutos.");
  }
}
export async function customerLoginIpThrottle() {
  const ip = getRequestHeader("x-nf-client-connection-ip") || "shared";
  const result = await opsDB().rpc("ma2_customer_limit", {
    p_key: await hashToken(`login:ip:${ip}`),
    p_max: 30,
    p_seconds: 900,
  });
  if (result.error || !result.data) throw new Error("Demasiados intentos. Espera 15 minutos.");
}
export async function customerSession(accountId: string, slug = "ma2") {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const r = await opsDB()
    .from("ma2_customer_sessions")
    .insert({
      token_hash: await hashToken(token),
      account_id: accountId,
      expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
    });
  if (r.error) throw new Error("No se pudo abrir la sesión");
  setCustomerCookie(customerCookie(slug), token, 30 * 86400);
}
export async function customerContext(slug: string) {
  return customerContextForShop(await customerShop(slug));
}

export function hasCustomerSessionCookie(slug = "ma2") {
  return (getCookie(customerCookie(slug)) || getCookie(COOKIE) || "").length === 72;
}

async function scopedCustomer(slug: string, businessId: string | null, accountFields: string) {
  const name = customerCookie(slug);
  const scoped = getCookie(name);
  const token = scoped || getCookie(COOKIE) || "";
  if (token.length !== 72) throw new Error("Inicia sesión para continuar");
  const { data: s, error } = await opsDB()
    .from("ma2_customer_sessions")
    .select("account_id,expires_at")
    .eq("token_hash", await hashToken(token))
    .maybeSingle();
  if (error || !s || Date.parse(s.expires_at) <= Date.now())
    throw new Error("Tu sesión terminó. Vuelve a entrar");
  const { data: account, error: accountError } = await opsDB()
    .from("ma2_customer_accounts")
    .select(accountFields==="*"?accountFields:accountFields+",email,email_verified_at")
    .eq("id", s.account_id)
    .eq("active", true)
    .maybeSingle();
  if (accountError || !account || account.business_id !== businessId)
    throw new Error("Inicia sesión en esta tienda");
  if (!businessId && !account.email_verified_at) {
    const {isCyberdocLogin,isGeneratedAccessEmail}=await import("./identity-policy");
    if(!account.email||(!isCyberdocLogin(account.email)&&!isGeneratedAccessEmail(account.email)))
      throw Error("Verifica tu correo con el enlace de recuperación para ver tus compras.");
  }
  const client = await readRecord(account.client_id);
  if (client.status !== "active" || client.module !== "clients" ||
    (businessId ? client.data.shopId !== businessId : Boolean(client.data.shopId && client.data.shopId !== "main")))
    throw new Error("Tu acceso está suspendido");
  if (!scoped && name !== COOKIE) {
    const remaining = Math.floor((Date.parse(s.expires_at) - Date.now()) / 1000);
    if (remaining > 0) setCustomerCookie(name, token, remaining);
  }
  return { account, client };
}

export async function customerContextForShop(shop: Awaited<ReturnType<typeof customerShop>>) {
  return { ...await scopedCustomer(shop.slug, shop.id, "*"), shop };
}

export async function customerCatalogTier() {
  const { account } = await scopedCustomer("ma2", null, "client_id,business_id,price_tier,must_change");
  return account.price_tier === "reseller" && !account.must_change ? "reseller" : "retail";
}
export async function customerLogoutSession(slug = "ma2") {
  const name = customerCookie(slug);
  let token = getCookie(name);
  if (!token && name !== COOKIE) {
    const previous = getCookie(COOKIE);
    if (previous?.length === 72) {
      // A legacy cookie may still belong to MA² or another shop in this browser.
      const shop = await customerShop(slug).catch(() => null);
      if (shop) {
        const context = await customerContextForShop(shop).catch(() => null);
        if (context) token = previous;
      }
    }
  }
  if (token) {
    const r = await opsDB()
      .from("ma2_customer_sessions")
      .delete()
      .eq("token_hash", await hashToken(token));
    if (r.error) throw new Error("No se pudo cerrar la sesión");
  }
  deleteCookie(name, { path: "/" });
}
export async function customerOwner(token: string) {
  const { requireOwnerCtx, requireFeature } = await import("@/lib/menus/menus.server");
  const ctx = await requireOwnerCtx(token);
  requireFeature(ctx.business, "customer_portal");
  if (ctx.business.serviceKind && ctx.business.serviceKind !== "store") throw new Error("Portal no disponible.");
  return ctx;
}
export async function customerRecords(clientId: string, shared = false, shopId: string | null = null) {
  const modules = shared ? [...CUSTOMER_RECORD_MODULES, "notices", "faq"] as const : CUSTOMER_RECORD_MODULES;
  const records = await readRecords(modules);
  return records.filter(
    (r) =>
      (shopId === null ? !r.data.shopId || r.data.shopId === "main" : r.data.shopId === shopId) &&
      (r.data.clientId === clientId ||
       (shared && shopId === null && ["notices", "faq"].includes(r.module) && r.status === "active")),
  );
}
