import { commercialPilotsPaused, isCommercialPilot } from "./pilot";
import { normalizeAppearance } from '@/lib/appearance/theme';
/** Acceso a datos de los catálogos de clientes (solo servidor). */
import {
  resolveShopFeatures,
  COMMERCIAL_FEATURES,
  effectiveCollaboratorFeatures,
  businessStatus,
  shopAllowsSpace,
  type FeatureKey,
  type MenuBackup,
  type MenuBackupVersion,
  type MenuBusiness,
  type MenuCategory,
  type MenuItem,
  type MenuSpace,
} from "./types";

type Row = Record<string, unknown>;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : Number(v ?? d) || d);
const bool = (v: unknown, d = true) => (typeof v === "boolean" ? v : d);

export function rowToBusiness(row: Row): MenuBusiness {
  const serviceKind=(row["service_kind"] as MenuBusiness["serviceKind"])??null;
  const features=resolveShopFeatures(row["features"],row["strict_modules"]===true);
  if(serviceKind && serviceKind!=="store") for (const key of COMMERCIAL_FEATURES) features[key]=false;
  return {
    id: str(row["id"]),
    slug: str(row["slug"]),
    name: str(row["name"]),
    ownerName: str(row["owner_name"]),
    ownerEmail: str(row["owner_email"]),
    strictModules: bool(row["strict_modules"], false),
    serviceKind,
    whatsapp: str(row["whatsapp"]),
    address: str(row["address"]),
    notes: str(row["notes"]),
    active: bool(row["active"]),
    sortIndex: num(row["sort_index"]),
    logoUrl: str(row["logo_url"]),
    appearance: normalizeAppearance(row["appearance"]),
    expiresOn: row["expires_on"] ? str(row["expires_on"]) : null,
    features,
    hasAccess: Boolean(str(row["access_hash"])),
    accessUsername: str(row["access_username"]),
    accessTemp: bool(row["access_temp"], true),
    accessSuspended: bool(row["access_suspended"], false),
    accessUpdatedAt: row["access_updated_at"] ? str(row["access_updated_at"]) : null,
    allowedSpaces: num(row["allowed_spaces"], 1),
    planName: str(row["plan_name"], "Plan base"),
    renewalPrice: num(row["renewal_price"], 0),
    billingDay: row["billing_day"] === null || row["billing_day"] === undefined ? null : num(row["billing_day"]),
    graceDays: num(row["grace_days"], 1),
    contractStartedOn: str(row["contract_started_on"]),
    whatsappTemplate: str(row["whatsapp_template"], "Hola {cliente}, aquí tienes tu entrega: {link}"),
    suspensionMessage: str(row["suspension_message"], "Servicio no disponible. Contacta al administrador."),
    multiAdmin: bool(row["multi_admin"], false),
  };
}

export function rowToCategory(row: Row): MenuCategory {
  return {
    id: str(row["id"]),
    businessId: str(row["business_id"]),
    spaceId: row["space_id"] ? str(row["space_id"]) : null,
    parentId: row["parent_id"] ? str(row["parent_id"]) : null,
    name: str(row["name"]),
    imageUrl: str(row["image_url"]),
    hidden: bool(row["hidden"], false),
    sortIndex: num(row["sort_index"]),
  };
}

export function rowToSpace(row: Row): MenuSpace {
  const kind = str(row["kind"], "catalog");
  return {
    id: str(row["id"]),
    businessId: str(row["business_id"]),
    kind: kind === "menu" || kind === "directory" || kind === "marketplace" ? kind : "catalog",
    name: str(row["name"]),
    subtitle: str(row["subtitle"]),
    imageUrl: str(row["image_url"]),
    slug: str(row["slug"]),
    hidden: bool(row["hidden"], false),
    sortIndex: num(row["sort_index"]),
    noticeEnabled: bool(row["notice_enabled"], false),
    noticeTitle: str(row["notice_title"]),
    noticeMessage: str(row["notice_message"]),
  };
}

export function rowToItem(row: Row): MenuItem {
  const cat = str(row["category_id"]);
  return {
    id: str(row["id"]),
    businessId: str(row["business_id"]),
    spaceId: row["space_id"] ? str(row["space_id"]) : null,
    categoryId: cat || null,
    name: str(row["name"]),
    description: str(row["description"]),
    price: num(row["price"]),
    priceText: str(row["price_text"]),
    imageUrl: str(row["image_url"]),
    whatsapp: str(row["whatsapp"]),
    whatsappMessage: str(row["whatsapp_message"]),
    available: bool(row["available"]),
    condition: str(row["item_condition"], "new") === "used" ? "used" : "new",
    sortIndex: num(row["sort_index"]),
  };
}

export async function listBusinesses(): Promise<MenuBusiness[]> {
  const db = await admin();
  const { data, error } = await db
    .from("menu_businesses")
    .select("*")
    .order("sort_index", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => rowToBusiness(r as Row));
}

/** Cuántas categorías y productos tiene cada negocio (para el panel de ventas). */
export async function countsByBusiness(): Promise<Record<string, { cats: number; items: number }>> {
  const db = await admin();
  const [cats, items] = await Promise.all([
    db.from("menu_categories").select("business_id"),
    db.from("menu_items").select("business_id"),
  ]);
  const out: Record<string, { cats: number; items: number }> = {};
  const bump = (id: string, key: "cats" | "items") => {
    out[id] = out[id] ?? { cats: 0, items: 0 };
    out[id][key] += 1;
  };
  for (const r of cats.data ?? []) bump(str((r as Row)["business_id"]), "cats");
  for (const r of items.data ?? []) bump(str((r as Row)["business_id"]), "items");
  return out;
}

export async function loadMenu(businessId: string) {
  const db = await admin();

  const [biz, spaces, cats, items] = await Promise.all([
    db.from("menu_businesses").select("*").eq("id", businessId).maybeSingle(),
    db.from("menu_spaces").select("*").eq("business_id", businessId).order("sort_index", { ascending: true }),
    db
      .from("menu_categories")
      .select("*")
      .eq("business_id", businessId)
      .order("sort_index", { ascending: true }),
    db
      .from("menu_items")
      .select("*")
      .eq("business_id", businessId)
      .order("sort_index", { ascending: true }),
  ]);
  if (!biz.data) throw new Error("Negocio no encontrado");
  return {
    business: rowToBusiness(biz.data as Row),
    spaces: (spaces.data ?? []).map((r) => rowToSpace(r as Row)),
    categories: (cats.data ?? []).map((r) => rowToCategory(r as Row)),
    items: (items.data ?? []).map((r) => rowToItem(r as Row)),
  };
}

/** Espacio público por slug. También devuelve datos mínimos si el servicio está suspendido. */
export async function loadCommercialSignIn(slug: string) {
  if(commercialPilotsPaused && isCommercialPilot(slug))return null;
  const db = await admin();
  const { data, error } = await db.from("menu_businesses").select("*")
    .eq("slug", slug).eq("service_kind", "store").maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { name, appearance, logoUrl } = rowToBusiness(data as Row);
  return { name, appearance, logoUrl };
}

export async function loadPublicMenu(slug: string) {
  const db = await admin();
  const { data: spaceRow } = await db.from("menu_spaces").select("*").eq("slug", slug).maybeSingle();
  const matchedSpaceSlug = Boolean(spaceRow);
  let businessRow: Row | null = null;
  let selectedSpace: MenuSpace | null = null;
  if (spaceRow) {
    selectedSpace = rowToSpace(spaceRow as Row);
    const { data } = await db.from("menu_businesses").select("*").eq("id", selectedSpace.businessId).maybeSingle();
    businessRow = (data as Row | null) ?? null;
    if (businessRow?.service_kind === "store" && businessRow.slug === slug) return { commercialSlug: slug };
  } else {
    const { data } = await db.from("menu_businesses").select("*").eq("slug", slug).maybeSingle();
    businessRow = (data as Row | null) ?? null;
    if (businessRow?.service_kind === "store") return { commercialSlug: slug };
    if (businessRow) {
      const businessId = str(businessRow["id"]);
      const { data: firstSpace } = await db.from("menu_spaces").select("*").eq("business_id", businessId).order("sort_index", { ascending: true }).limit(1).maybeSingle();
      if (firstSpace) selectedSpace = rowToSpace(firstSpace as Row);
    }
  }
  if (!businessRow) return null;
  const business = rowToBusiness(businessRow);
  const demo = isCommercialPilot(business.slug);
  if(demo && commercialPilotsPaused)return null;
  const status = businessStatus(business);
  const { data: visibleSpaceRows } = await db
    .from("menu_spaces")
    .select("*")
    .eq("business_id", business.id)
    .eq("hidden", false)
    .order("sort_index", { ascending: true });
  const visibleSpaces = (visibleSpaceRows ?? []).map((r) => rowToSpace(r as Row)).filter(s=>shopAllowsSpace(business,s.kind));
  if (!matchedSpaceSlug && (!selectedSpace || selectedSpace.hidden || !shopAllowsSpace(business,selectedSpace.kind))) selectedSpace = visibleSpaces[0] ?? null;
  if ((business.strictModules && business.accessSuspended) || status === "apagado" || status === "vencido" || !selectedSpace || selectedSpace.hidden || !shopAllowsSpace(business,selectedSpace.kind) || !visibleSpaces.length) {
    return {
      unavailable: true as const,
      status,
      business: { name: business.name, ownerName: "", whatsapp: !demo && business.features.show_whatsapp ? business.whatsapp : "", suspensionMessage: business.suspensionMessage },
      space: business.strictModules ? null : selectedSpace,
    };
  }

  const f = demo ? { ...business.features, show_whatsapp: false } : business.features;
  const [cats, items] = await Promise.all([
    db.from("menu_categories").select("*").eq("business_id", business.id).order("sort_index", { ascending: true }),
    db.from("menu_items").select("*").eq("business_id", business.id).eq("available", true).order("sort_index", { ascending: true }),
  ]);
  const visibleSpaceIds = new Set(visibleSpaces.map((space) => space.id));
  const publicSpace = (space: MenuSpace) => business.strictModules && !f.notices
    ? { ...space, noticeEnabled: false, noticeTitle: "", noticeMessage: "" }
    : space;

  return {
    unavailable: false as const,
    business: {
      ...business, features: f, notes: "", ownerEmail: "", ownerName: business.strictModules ? "" : business.ownerName, accessUsername: "", address: f.show_address ? business.address : "", whatsapp: f.show_whatsapp ? business.whatsapp : "",
      accessTemp: false, accessSuspended: false, accessUpdatedAt: null, hasAccess: false,
    },
    spaces: visibleSpaces.map(publicSpace),
    space: publicSpace(selectedSpace),
    categories: (cats.data ?? [])
      .map((r) => rowToCategory(r as Row))
      .filter((c) => !c.hidden && Boolean(c.spaceId && visibleSpaceIds.has(c.spaceId))),
    items: (items.data ?? []).map((r) => {
      const it = rowToItem(r as Row);
      return { ...it, ...(demo ? { whatsapp: "", whatsappMessage: "" } : {}), price: f.show_prices ? it.price : 0, priceText: f.show_prices ? it.priceText : "", description: f.show_descriptions ? it.description : "", imageUrl: f.show_photos ? it.imageUrl : "" };
    }).filter((it) => Boolean(it.spaceId && visibleSpaceIds.has(it.spaceId))),
  };
}

/* ------------------------- Acceso del dueño (clientes) ------------------------ */

const enc = new TextEncoder();
const MAX_ITER = 100_000;

export async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: MAX_ITER },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Contraseña temporal aleatoria para flujos heredados de administradores adicionales. */
export function tempPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function secret() {
  const value = process.env["MA2_SESSION_SECRET"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!value) throw new Error("Falta MA2_SESSION_SECRET o SUPABASE_SERVICE_ROLE_KEY en el servidor");
  return value;
}

async function sign(payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Token firmado con el id del negocio y quién entró; el navegador nunca decide la sesión. */
export async function makeOwnerToken(businessId: string, actorName = "Dueño") {
  const clean = actorName.replace(/[~.]/g, " ").trim() || "Dueño";
  const payload = `${businessId}~${encodeURIComponent(clean)}~${Date.now() + 1000 * 60 * 60 * 24 * 30}~${crypto.randomUUID()}`;
  const token = `${payload}.${await sign(payload)}`;
  const { createServerSession } = await import("@/lib/sessions.server");
  await createServerSession(clean, { token, hours: 24 * 30, ownerBusinessId: businessId });
  return token;
}

export async function readOwnerToken(
  token: string,
): Promise<{ id: string; actor: string; kind: "dueno" | "equipo"; adminId: string; createdAt: string }> {
  const raw = token ?? "";
  const cut = raw.lastIndexOf(".");
  if (cut < 1) throw new Error("Sesión no válida, vuelve a entrar");
  const payload = raw.slice(0, cut);
  const sig = raw.slice(cut + 1);
  if ((await sign(payload)) !== sig) throw new Error("Sesión no válida, vuelve a entrar");
  const [id, encodedActor, expiry, nonce] = payload.split("~");
  if (!/^[0-9a-f-]{36}$/i.test(id || "") || !nonce || !Number.isFinite(Number(expiry)) || Number(expiry) <= Date.now())
    throw new Error("Tu sesión terminó, vuelve a entrar");
  const { requireServerSession } = await import("@/lib/sessions.server");
  const session = await requireServerSession(raw, id);
  const actor = decodeURIComponent(encodedActor || "");
  const kind = actor.startsWith("equipo:") ? "equipo" : "dueno";
  const rest = actor.replace(/^(equipo|dueno):/, "");
  const [adminId = "", ...nameParts] = kind === "equipo" ? rest.split(":") : ["", rest];
  const name = kind === "equipo" ? nameParts.join(":") : rest;
  return { id, actor: name || "Dueño", kind, adminId, createdAt: session.createdAt };
}

export async function ownerLogout(token: string) {
  await readOwnerToken(token);
  const { revokeServerSession } = await import("@/lib/sessions.server");
  await revokeServerSession(token);
}

/** Carga el negocio del dueño validando token, estado y vencimiento. */
export async function requireOwnerCtx(token: string, allowTemporary = false): Promise<{
  business: MenuBusiness;
  actor: string;
  kind: "dueno" | "equipo";
  adminId: string;
  mustChange: boolean;
}> {
  const { id, actor, kind, adminId, createdAt } = await readOwnerToken(token);
  const db = await admin();
  const { data } = await db.from("menu_businesses").select("*").eq("id", id).maybeSingle();
  if (!data) throw new Error("Negocio no encontrado");
  const business = rowToBusiness(data as Row);
  if(commercialPilotsPaused && isCommercialPilot(business.slug))throw new Error("Acceso no disponible");
  if (business.accessSuspended) throw new Error("Tu acceso está suspendido");
  const status = businessStatus(business);
  if (status === "apagado") throw new Error("Tu catálogo está apagado");
  if (status === "vencido") throw new Error("Tu acceso venció");
  let mustChange = business.accessTemp;
  if (kind === "dueno" && (!business.hasAccess || (business.accessUpdatedAt && Date.parse(createdAt) < Date.parse(business.accessUpdatedAt))))
    throw new Error("Tu acceso cambió. Vuelve a entrar.");
  if (kind === "equipo") {
    if (!business.multiAdmin) throw new Error("Tu acceso está suspendido");
    const {opsDB}=await import("@/lib/workspace/operations.server");
    const { data: row } = await opsDB()
      .from("menu_admins")
      .select("suspended,access_temp,delegated_features,credentials_issued_at")
      .eq("id", adminId)
      .eq("business_id", business.id)
      .maybeSingle();
    if (!row || bool((row as Row)["suspended"], false))
      throw new Error("Tu acceso está suspendido");
    if(row.credentials_issued_at && Date.parse(createdAt)<Date.parse(row.credentials_issued_at))
      throw new Error("Tu acceso cambió. Vuelve a entrar.");
    mustChange = row.access_temp === true;
    if (business.strictModules || row.delegated_features)
      business.features = effectiveCollaboratorFeatures(business.features,row.delegated_features);

  }
  if (mustChange && !allowTemporary) throw new Error("Establece tu contraseña antes de abrir los módulos.");
  return { business, actor, kind, adminId, mustChange };
}

export async function requireOwner(token: string): Promise<MenuBusiness> {
  return (await requireOwnerCtx(token)).business;
}

export function requireFeature(business: MenuBusiness, key: FeatureKey) {
  if (!business.features[key]) throw new Error("No tienes ese permiso autorizado");
}

/** Valida contraseña del dueño (o de un administrador adicional) y devuelve su token. */
export async function ownerLogin(username: string, password: string, shopSlug?: string) {
  const db = await admin();
  const clean = username.trim().toLowerCase();
  const [businessLogin, helperName] = clean.split("/");
  let data;
  if (shopSlug) {
    const lookup = await db.from("menu_businesses").select("*")
      .eq("slug", shopSlug).eq("service_kind", "store").maybeSingle();
    const row = lookup.data as Row | null;
    if (row && (helperName === undefined
      ? [str(row.access_username), str(row.owner_email).toLowerCase(), shopSlug].includes(clean)
      : businessLogin === shopSlug && /^[a-z0-9][a-z0-9._-]{2,29}$/.test(helperName) && clean === `${shopSlug}/${helperName}`)) {
      data = row;
    }
  } else if (helperName !== undefined) {
    if (!businessLogin || !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(helperName) || clean !== `${businessLogin}/${helperName}`)
      throw new Error("Usuario o contraseña incorrectos");
    const lookup = await db.from("menu_businesses").select("*").eq("slug", businessLogin).maybeSingle();
    data = lookup.data;
  } else {
    const lookup = await db.from("menu_businesses").select("*").eq("access_username", clean).maybeSingle();
    data = lookup.data;
    // Los propietarios y ayudantes anteriores también pueden usar el slug de su negocio.
    if (!data) {
      const legacy = await db.from("menu_businesses").select("*").eq("slug", clean).maybeSingle();
      data = legacy.data;
    }
  }
  if (!data) throw new Error("Usuario o contraseña incorrectos");
  const business = rowToBusiness(data as Row);
  if(commercialPilotsPaused && isCommercialPilot(business.slug))throw new Error("Acceso no disponible");
  const salt = str((data as Row)["access_salt"]);
  const hash = str((data as Row)["access_hash"]);

  let actor = business.ownerName || "Dueño";
  let temp = business.accessTemp;
  let adminId: string | null = null;
  let matched = helperName === undefined && Boolean(hash && salt) && (await hashPassword(password, salt)) === hash;

  if (!matched && business.multiAdmin) {
    const team = db.from("menu_admins").select("*").eq("business_id", business.id);
    const { data: admins } = await (helperName === undefined
      ? team.is("username", null)
      : team.eq("username", helperName));
    for (const row of admins ?? []) {
      const r = row as Row;
      const s = str(r["access_salt"]);
      const h = str(r["access_hash"]);
      if (!s || !h) continue;
      if ((await hashPassword(password, s)) !== h) continue;
      if (bool(r["suspended"], false)) throw new Error("Tu acceso está suspendido");
      matched = true;
      adminId = str(r["id"]);
      actor = str(r["name"]) || "Administrador";
      temp = bool(r["access_temp"], true);
      break;
    }
  }

  if (matched && temp && !adminId && business.strictModules && business.accessUpdatedAt &&
    Date.now()-Date.parse(business.accessUpdatedAt)>86400000)
    throw new Error("La clave temporal venció. Solicita otra a la administradora.");
  if (!matched) {
    if (helperName === undefined && (!hash || !salt)) throw new Error("Este negocio todavía no tiene contraseña asignada");
    throw new Error("Usuario o contraseña incorrectos");
  }
  if (business.accessSuspended) throw new Error("Tu acceso está suspendido");
  const status = businessStatus(business);
  if (status === "apagado" || status === "vencido")
    throw new Error(status === "vencido" ? "Tu acceso venció" : "Tu catálogo está apagado");

  if (adminId)
    await db
      .from("menu_admins")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", adminId);

  await logAudit({
    businessId: business.id,
    actorKind: adminId ? "equipo" : "dueno",
    actorName: actor,
    action: "acceso",
    target: "Sesión",
    field: "Entró al panel",
  });

  return {
    token: await makeOwnerToken(
      business.id,
      adminId ? `equipo:${adminId}:${actor}` : `dueno:${actor}`,
    ),
    business,
    mustChange: temp,
    adminId,
  };
}

/* ------------------------------- Bitácora ------------------------------- */

export async function logAudit(entry: {
  businessId: string;
  actorKind: "dueno" | "admin" | "equipo";
  actorName: string;
  action: string;
  target: string;
  field?: string;
  before?: string | number | boolean;
  after?: string | number | boolean;
}) {
  const db = await admin();
  await db.from("menu_audit").insert({
    business_id: entry.businessId,
    actor_kind: entry.actorKind,
    actor_name: entry.actorName.slice(0, 80),
    action: entry.action,
    target: entry.target.slice(0, 120),
    field: entry.field ?? "",
    before_value: entry.before === undefined ? "" : String(entry.before),
    after_value: entry.after === undefined ? "" : String(entry.after),
  });
}

export async function listAudit(businessId: string, limit = 200) {
  const db = await admin();
  const { data, error } = await db
    .from("menu_audit")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const row = r as Row;
    return {
      id: str(row["id"]),
      businessId: str(row["business_id"]),
      actorKind: str(row["actor_kind"], "dueno") as "dueno" | "admin" | "equipo",
      actorName: str(row["actor_name"]),
      action: str(row["action"]),
      target: str(row["target"]),
      field: str(row["field"]),
      before: str(row["before_value"]),
      after: str(row["after_value"]),
      createdAt: str(row["created_at"]),
    };
  });
}

/* --------------------------- Respaldos versionados --------------------------- */

/** Arma el respaldo JSON del catálogo tal como está ahora. */
export async function buildBackup(businessId: string): Promise<MenuBackup> {
  const { business, categories, items } = await loadMenu(businessId);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  return {
    kind: "ma2-menu-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    business: {
      name: business.name,
      ownerName: business.ownerName,
      whatsapp: business.whatsapp,
      address: business.address,
      logoUrl: business.logoUrl,
      notes: business.notes,
    },
    categories: categories.map((c) => ({ name: c.name, sortIndex: c.sortIndex })),
    items: items.map((i) => ({
      category: i.categoryId ? (catName.get(i.categoryId) ?? null) : null,
      name: i.name,
      description: i.description,
      price: i.price,
      priceText: i.priceText,
      imageUrl: i.imageUrl,
      available: i.available,
      sortIndex: i.sortIndex,
    })),
  };
}

function rowToBackupVersion(row: Row): MenuBackupVersion {
  return {
    id: str(row["id"]),
    businessId: str(row["business_id"]),
    version: num(row["version"], 1),
    origin: str(row["origin"], "export") as MenuBackupVersion["origin"],
    label: str(row["label"]),
    actorKind: str(row["actor_kind"], "admin") as MenuBackupVersion["actorKind"],
    actorName: str(row["actor_name"]),
    categoriesCount: num(row["categories_count"]),
    itemsCount: num(row["items_count"]),
    createdAt: str(row["created_at"]),
  };
}

/** Guarda una versión del respaldo y devuelve su ficha (sin el contenido). */
export async function saveBackupVersion(input: {
  businessId: string;
  origin: MenuBackupVersion["origin"];
  label: string;
  actorKind: MenuBackupVersion["actorKind"];
  actorName: string;
  payload: MenuBackup;
}): Promise<MenuBackupVersion> {
  const db = await admin();
  const { data: last } = await db
    .from("menu_backups")
    .select("version")
    .eq("business_id", input.businessId)
    .order("version", { ascending: false })
    .limit(1);
  const version = num((last?.[0] as Row | undefined)?.["version"], 0) + 1;
  const { data, error } = await db
    .from("menu_backups")
    .insert({
      business_id: input.businessId,
      version,
      origin: input.origin,
      label: input.label.slice(0, 160),
      actor_kind: input.actorKind,
      actor_name: input.actorName.slice(0, 80),
      categories_count: input.payload.categories.length,
      items_count: input.payload.items.length,
      payload: JSON.parse(JSON.stringify(input.payload)) as never,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return rowToBackupVersion(data as Row);
}

/** Versiones guardadas de un negocio, de la más reciente a la más vieja. */
export async function listBackups(businessId: string, limit = 50): Promise<MenuBackupVersion[]> {
  const db = await admin();
  const { data, error } = await db
    .from("menu_backups")
    .select(
      "id,business_id,version,origin,label,actor_kind,actor_name,categories_count,items_count,created_at",
    )
    .eq("business_id", businessId)
    .order("version", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => rowToBackupVersion(r as Row));
}

/** Contenido completo de una versión guardada. */
export async function getBackupPayload(id: string, businessId: string): Promise<MenuBackup> {
  const db = await admin();
  const { data, error } = await db
    .from("menu_backups")
    .select("payload,business_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || str((data as Row)["business_id"]) !== businessId)
    throw new Error("Esa versión no pertenece a este negocio");
  return (data as Row)["payload"] as unknown as MenuBackup;
}

/** Resumen legible de qué campos cambiaron al restaurar. */
export function diffBackups(before: MenuBackup, after: MenuBackup) {
  const prev = new Map(before.items.map((i) => [i.name.toLowerCase(), i]));
  const counters = { precio: 0, descripcion: 0, foto: 0, disponibilidad: 0, categoria: 0 };
  let nuevos = 0;
  for (const it of after.items) {
    const old = prev.get(it.name.toLowerCase());
    if (!old) {
      nuevos += 1;
      continue;
    }
    if (old.price !== it.price || old.priceText !== it.priceText) counters.precio += 1;
    if (old.description !== it.description) counters.descripcion += 1;
    if (old.imageUrl !== it.imageUrl) counters.foto += 1;
    if (old.available !== it.available) counters.disponibilidad += 1;
    if ((old.category ?? "") !== (it.category ?? "")) counters.categoria += 1;
    prev.delete(it.name.toLowerCase());
  }
  const eliminados = prev.size;
  const partes = Object.entries(counters)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k}: ${n}`);
  if (nuevos) partes.push(`nuevos: ${nuevos}`);
  if (eliminados) partes.push(`quitados: ${eliminados}`);
  return {
    ...counters,
    nuevos,
    eliminados,
    resumen: partes.length ? partes.join(" · ") : "sin cambios",
  };
}

/**
 * Aplica un respaldo a un negocio: guarda antes una versión automática,
 * registra en la bitácora el origen, el resultado y qué campos se reemplazaron.
 */
export async function applyBackup(input: {
  businessId: string;
  backup: MenuBackup;
  replace: boolean;
  origin: string;
  actorKind: "dueno" | "admin" | "equipo";
  actorName: string;
}): Promise<{ categories: number; items: number; resumen: string; snapshotVersion: number }> {
  const db = await admin();
  const bid = input.businessId;
  const before = await buildBackup(bid);
  const snapshot = await saveBackupVersion({
    businessId: bid,
    origin: "auto",
    label: `Respaldo automático antes de ${input.origin}`,
    actorKind: input.actorKind,
    actorName: input.actorName,
    payload: before,
  });

  if (input.replace) {
    await db.from("menu_items").delete().eq("business_id", bid);
    await db.from("menu_categories").delete().eq("business_id", bid);
  }

  const catId = new Map<string, string>();
  if (!input.replace) {
    const { data: existing } = await db
      .from("menu_categories")
      .select("id,name")
      .eq("business_id", bid);
    for (const r of existing ?? []) {
      const row = r as { id: string; name: string };
      catId.set(row.name, row.id);
    }
  }
  for (const c of input.backup.categories) {
    if (catId.has(c.name)) continue;
    const { data: row, error } = await db
      .from("menu_categories")
      .insert({ business_id: bid, name: c.name, sort_index: c.sortIndex })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    catId.set(c.name, (row as { id: string }).id);
  }

  if (input.backup.items.length) {
    const { error } = await db.from("menu_items").insert(
      input.backup.items.map((i) => ({
        business_id: bid,
        category_id: i.category ? (catId.get(i.category) ?? null) : null,
        name: i.name,
        description: i.description,
        price: i.price,
        price_text: i.priceText,
        image_url: i.imageUrl,
        available: i.available,
        sort_index: i.sortIndex,
      })),
    );
    if (error) throw new Error(error.message);
  }

  const diff = diffBackups(before, input.backup);
  await logAudit({
    businessId: bid,
    actorKind: input.actorKind,
    actorName: input.actorName,
    action: "respaldo",
    target: "Catálogo",
    field: `${input.replace ? "Restauró reemplazando todo" : "Importó agregando"} · origen: ${input.origin} · respaldo previo v${snapshot.version}`,
    before: `${before.items.length} productos, ${before.categories.length} categorías`,
    after: `${input.backup.items.length} productos, ${input.backup.categories.length} categorías · campos reemplazados → ${diff.resumen}`,
  });

  return {
    categories: input.backup.categories.length,
    items: input.backup.items.length,
    resumen: diff.resumen,
    snapshotVersion: snapshot.version,
  };
}
