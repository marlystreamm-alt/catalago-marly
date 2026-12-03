/** Funciones del dueño del catálogo (modo "Mi menú"), validadas con su token de sesión. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {shopAllowsSpace} from "./types";
import type { MenuCategory, MenuItem, MenuSpace, OwnerData } from "./types";

const token = z.string().min(10);
const shopSlug = z.string().min(1).max(80).optional();

export const ownerSignIn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ username: z.string().min(1).max(200), password: z.string().min(4).max(120), shopSlug }).parse(d),
  )
  .handler(async ({ data }): Promise<{ token: string; mustChangePassword: boolean }> => {
    const { customerThrottle } = await import("@/lib/customer/customer.server");
    await customerThrottle("owner-login", data.username.trim().toLowerCase(), 10);
    const { ownerLogin } = await import("./menus.server");
    const { token: t, mustChange } = await ownerLogin(data.username, data.password, data.shopSlug);
    return { token: t, mustChangePassword: mustChange };
  });

export const ownerLoad = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ token, shopSlug }).parse(d))
  .handler(async ({ data }): Promise<OwnerData> => {
    const { requireOwnerCtx, loadMenu } = await import("./menus.server");
    const { business, actor, kind, mustChange } = await requireOwnerCtx(data.token,true);
    if (data.shopSlug && (business.serviceKind !== "store" || business.slug !== data.shopSlug))
      throw new Error("Inicia sesión con el acceso de esta tienda.");
    const menu = !mustChange && business.features.catalog_manage
      ? await loadMenu(business.id) : {business,spaces:[],categories:[],items:[]};
    const spaces=menu.spaces.filter(space=>shopAllowsSpace(business,space.kind)).map(space =>
      business.strictModules && !business.features.notices
        ? { ...space, noticeEnabled: false, noticeTitle: "", noticeMessage: "" }
        : space,
    );
    const allowedSpaceIds=new Set(spaces.map(space=>space.id));
    const expiry = kind === "dueno" && business.expiresOn
      ? await (await import("@/lib/workspace/operations.server")).opsDB()
          .from("martgor_shop_expiry_notices").select("days_before,expires_on")
          .eq("business_id", business.id).eq("expires_on", business.expiresOn)
          .order("days_before", { ascending: true }).limit(1).maybeSingle()
      : null;
    const notice = expiry?.data;
    return {
      ...menu, spaces, categories:menu.categories.filter(r=>r.spaceId && allowedSpaceIds.has(r.spaceId)),
      items:menu.items.filter(r=>r.spaceId && allowedSpaceIds.has(r.spaceId)),
      expiryNotice: notice ? { daysBefore: notice.days_before, expiresOn: notice.expires_on } : undefined,
      features: business.features,
      mustChangePassword: mustChange,
      actorName: actor,
      actorKind: kind,
    };
  });

export const ownerSignOut = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ token }).parse(d))
  .handler(async ({ data }) => {
    const { ownerLogout } = await import("./menus.server");
    await ownerLogout(data.token);
    return { ok: true as const };
  });

export const ownerChangePassword = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ token, password: z.string().min(12, "Mínimo 12 caracteres").max(120) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { requireOwnerCtx, hashPassword, randomSalt, logAudit } = await import("./menus.server");
    const { business, actor, kind, adminId } = await requireOwnerCtx(data.token,true);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const salt = randomSalt();
    const hash = await hashPassword(data.password, salt);
    const error =
      kind === "equipo"
        ? (
            await (await import("@/lib/workspace/operations.server")).opsDB()
              .from("menu_admins")
              .update({ access_salt: salt, access_hash: hash, access_temp: false, credentials_issued_at:new Date().toISOString() })
              .eq("id", adminId)
          ).error
        : (
            await supabaseAdmin
              .from("menu_businesses")
              .update({
                access_salt: salt,
                access_hash: hash,
                access_updated_at: new Date().toISOString(),
                access_temp: false,
              })
              .eq("id", business.id)
          ).error;
    if (error) throw new Error(error.message);
    await logAudit({
      businessId: business.id,
      actorKind: kind,
      actorName: actor,
      action: "acceso",
      target: "Contraseña",
      field: "Cambió su contraseña",
    });
    const {ownerLogout}=await import("./menus.server");
    await ownerLogout(data.token);
    return { ok: true as const };
  });

export const ownerSaveBusiness = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token,
        name: z.string().min(1).max(80),
        whatsapp: z.string().max(40).default(""),
        address: z.string().max(160).default(""),
        logoUrl: z.string().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { requireOwnerCtx, requireFeature, logAudit } = await import("./menus.server");
    const { business, actor, kind } = await requireOwnerCtx(data.token);
    requireFeature(business, "edit_business");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("menu_businesses")
      .update({
        name: data.name.trim(),
        whatsapp: data.whatsapp,
        address: data.address,
        logo_url: data.logoUrl,
      })
      .eq("id", business.id);
    if (error) throw new Error(error.message);
    const changes: [string, string, string][] = [];
    if (data.name.trim() !== business.name)
      changes.push(["Nombre", business.name, data.name.trim()]);
    if (data.whatsapp !== business.whatsapp)
      changes.push(["WhatsApp", business.whatsapp, data.whatsapp]);
    if (data.address !== business.address)
      changes.push(["Dirección", business.address, data.address]);
    if (data.logoUrl !== business.logoUrl)
      changes.push(["Logo", business.logoUrl ? "sí" : "no", data.logoUrl ? "sí" : "no"]);
    for (const [field, before, after] of changes)
      await logAudit({
        businessId: business.id,
        actorKind: kind,
        actorName: actor,
        action: "negocio",
        target: business.name,
        field,
        before,
        after,
      });
    return { ok: true as const };
  });

export const ownerSaveSpace = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({
    token,
    id: z.string().uuid().optional(),
    kind: z.enum(["catalog", "menu", "directory", "marketplace"]),
    name: z.string().min(1).max(80),
    subtitle: z.string().max(180).default(""),
    imageUrl: z.string().default(""),
    slug: z.string().default(""),
    hidden: z.boolean().default(false),
    sortIndex: z.number().int().default(0),
    noticeEnabled: z.boolean().default(false),
    noticeTitle: z.string().max(80).default(""),
    noticeMessage: z.string().max(500).default(""),
  }).parse(d))
  .handler(async ({ data }): Promise<MenuSpace> => {
    const { requireOwnerCtx, requireFeature, rowToSpace } = await import("./menus.server");
    const { business } = await requireOwnerCtx(data.token);
    requireFeature(business, "catalog_manage");
    if (business.strictModules) requireFeature(business, "edit_categories");
    if (!shopAllowsSpace(business,data.kind)) throw new Error("El tipo de sección no está autorizado.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.id) {
      const { count } = await supabaseAdmin.from("menu_spaces").select("id", { count: "exact", head: true }).eq("business_id", business.id);
      if ((count ?? 0) >= business.allowedSpaces) throw new Error(`Tu contratación permite ${business.allowedSpaces} pestaña(s). Solicita una pestaña adicional al administrador.`);
    }
    let slug = (data.slug || data.name).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `espacio-${Date.now()}`;
    if (!data.id) { let n = 2; while ((await supabaseAdmin.from("menu_spaces").select("id").eq("slug", slug).maybeSingle()).data) slug = `${slug}-${n++}`; }
    const payload = { business_id: business.id, kind: data.kind, name: data.name.trim(), subtitle: data.subtitle, image_url: data.imageUrl, slug, hidden: data.hidden, sort_index: data.sortIndex, ...(business.features.notices ? { notice_enabled: data.noticeEnabled, notice_title: data.noticeTitle, notice_message: data.noticeMessage } : {}), updated_at: new Date().toISOString() };
    const q = data.id ? supabaseAdmin.from("menu_spaces").update(payload).eq("id", data.id).eq("business_id", business.id).select("*").single() : supabaseAdmin.from("menu_spaces").insert(payload).select("*").single();
    const { data: row, error } = await q; if (error) throw new Error(error.message);
    if (!data.id && !business.strictModules) {
      const saved = rowToSpace(row as Record<string, unknown>);
      const cname = data.kind === "menu" ? "Platillos" : data.kind === "directory" ? "Negocios" : data.kind === "marketplace" ? "Productos" : "General";
      const { data: cat } = await supabaseAdmin.from("menu_categories").insert({ business_id: business.id, space_id: saved.id, name: cname, sort_index: 0 }).select("id").single();
      await supabaseAdmin.from("menu_items").insert({ business_id: business.id, space_id: saved.id, category_id: cat?.id ?? null, name: data.kind === "menu" ? "Platillo de ejemplo" : data.kind === "directory" ? "Negocio de ejemplo" : data.kind === "marketplace" ? "Producto de ejemplo" : "Producto o servicio de ejemplo", description: "Edita esta tarjeta con tu información.", price: 0, price_text: data.kind === "directory" ? "" : "Consultar", available: true, sort_index: 0 });
    }
    return rowToSpace(row as Record<string, unknown>);
  });

export const ownerDeleteSpace = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ token, id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { requireOwnerCtx, requireFeature } = await import("./menus.server");
    const { business } = await requireOwnerCtx(data.token);
    requireFeature(business, "catalog_manage");
    if (business.strictModules) requireFeature(business, "edit_categories");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await supabaseAdmin.from("menu_spaces").select("id", { count: "exact", head: true }).eq("business_id", business.id);
    if (!business.strictModules && (count ?? 0) <= 1) throw new Error("Debes conservar al menos una pestaña.");
    const { error } = await supabaseAdmin.from("menu_spaces").delete().eq("id", data.id).eq("business_id", business.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

async function requireOwnerSpace(business: OwnerData["business"], spaceId: string) {
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {rowToSpace}=await import("./menus.server");
  const result=await supabaseAdmin.from("menu_spaces").select("*").eq("business_id",business.id).eq("id",spaceId).maybeSingle();
  if (!result.data || result.error || !shopAllowsSpace(business,rowToSpace(result.data).kind))
    throw new Error("Sección no disponible.");
}

export const ownerSaveCategory = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token,
        id: z.string().optional(),
        spaceId: z.string().uuid(),
        parentId: z.string().uuid().nullable().default(null),
        name: z.string().min(1).max(60),
        imageUrl: z.string().max(1000).default(""),
        hidden: z.boolean().default(false),
        sortIndex: z.number().int().default(0),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<MenuCategory> => {
    const { requireOwnerCtx, requireFeature, rowToCategory, logAudit } =
      await import("./menus.server");
    const { business, actor, kind } = await requireOwnerCtx(data.token);
    requireFeature(business, "catalog_manage");
    await requireOwnerSpace(business,data.spaceId);
    requireFeature(business, "edit_categories");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const payload = {
      business_id: business.id,
      space_id: data.spaceId,
      parent_id: data.parentId,
      name: data.name.trim(),
      image_url: data.imageUrl,
      hidden: data.hidden,
      sort_index: data.sortIndex,
    };
    const q = data.id
      ? supabaseAdmin
          .from("menu_categories")
          .update(payload)
          .eq("id", data.id)
          .eq("business_id", business.id)
          .select("*")
          .single()
      : supabaseAdmin.from("menu_categories").insert(payload).select("*").single();
    const { data: row, error } = await q;
    if (error) throw new Error(error.message);
    await logAudit({
      businessId: business.id,
      actorKind: kind,
      actorName: actor,
      action: data.id ? "categoria" : "creacion",
      target: data.name.trim(),
      field: data.id ? "Editó la categoría" : "Creó la categoría",
    });
    return rowToCategory(row as Record<string, unknown>);
  });

export const ownerDeleteCategory = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ token, id: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const { requireOwnerCtx, requireFeature, logAudit } = await import("./menus.server");
    const { business, actor, kind } = await requireOwnerCtx(data.token);
    requireFeature(business, "catalog_manage");
    requireFeature(business, "edit_categories");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prev } = await supabaseAdmin
      .from("menu_categories")
      .select("name")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("menu_categories")
      .delete()
      .eq("id", data.id)
      .eq("business_id", business.id);
    if (error) throw new Error(error.message);
    await logAudit({
      businessId: business.id,
      actorKind: kind,
      actorName: actor,
      action: "eliminacion",
      target: String((prev as { name?: string } | null)?.name ?? "Categoría"),
      field: "Eliminó la categoría",
    });
    return { ok: true as const };
  });

export const ownerSaveItem = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token,
        id: z.string().optional(),
        spaceId: z.string().uuid(),
        categoryId: z.string().nullable().default(null),
        name: z.string().min(1).max(80),
        description: z.string().max(400).default(""),
        price: z.number().min(0).default(0),
        priceText: z.string().default(""),
        imageUrl: z.string().default(""),
        whatsapp: z.string().max(40).default(""),
        whatsappMessage: z.string().max(240).default(""),
        available: z.boolean().default(true),
        condition: z.enum(["new","used"]).default("new"),
        sortIndex: z.number().int().default(0),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<MenuItem> => {
    const { requireOwnerCtx, requireFeature, rowToItem, logAudit } = await import("./menus.server");
    const { business, actor, kind } = await requireOwnerCtx(data.token);
    requireFeature(business, "catalog_manage");
    await requireOwnerSpace(business,data.spaceId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!data.id) {
      requireFeature(business, "add_items");
      const { data: row, error } = await supabaseAdmin
        .from("menu_items")
        .insert({
          business_id: business.id,
          space_id: data.spaceId,
          category_id: data.categoryId,
          name: data.name.trim(),
          description: data.description,
          price: data.price,
          price_text: data.priceText,
          image_url: data.imageUrl,
          whatsapp: data.whatsapp,
          whatsapp_message: data.whatsappMessage,
          available: data.available,
          item_condition: data.condition,
          sort_index: data.sortIndex,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await logAudit({
        businessId: business.id,
        actorKind: kind,
        actorName: actor,
        action: "creacion",
        target: data.name.trim(),
        field: "Creó el producto",
      });
      return rowToItem(row as Record<string, unknown>);
    }

    const { data: current } = await supabaseAdmin
      .from("menu_items")
      .select("*")
      .eq("id", data.id)
      .eq("business_id", business.id)
      .maybeSingle();
    if (!current) throw new Error("Producto no encontrado");
    const prev = rowToItem(current as Record<string, unknown>);

    if (data.price !== prev.price || data.priceText !== prev.priceText)
      requireFeature(business, "edit_prices");
    if (data.name.trim() !== prev.name || data.description !== prev.description || data.condition !== (prev.condition ?? "new"))
      requireFeature(business, "edit_item_text");
    if (data.imageUrl !== prev.imageUrl) requireFeature(business, "edit_photos");
    if (data.whatsapp !== prev.whatsapp || data.whatsappMessage !== prev.whatsappMessage) requireFeature(business, "per_item_whatsapp");
    if (data.available !== prev.available) requireFeature(business, "toggle_items");
    if (data.categoryId !== prev.categoryId || data.spaceId !== prev.spaceId) requireFeature(business, "edit_categories");

    const { data: row, error } = await supabaseAdmin
      .from("menu_items")
      .update({
        space_id: data.spaceId,
        category_id: data.categoryId,
        name: data.name.trim(),
        description: data.description,
        price: data.price,
        price_text: data.priceText,
        image_url: data.imageUrl,
        whatsapp: data.whatsapp,
        whatsapp_message: data.whatsappMessage,
        available: data.available,
        item_condition: data.condition,
        sort_index: data.sortIndex,
      })
      .eq("id", data.id)
      .eq("business_id", business.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    const changes: [string, string, string, string][] = [];
    if (data.price !== prev.price)
      changes.push(["precio", "Precio", `$${prev.price}`, `$${data.price}`]);
    if (data.priceText !== prev.priceText)
      changes.push(["precio", "Precio en texto", prev.priceText, data.priceText]);
    if (data.name.trim() !== prev.name)
      changes.push(["edicion", "Nombre", prev.name, data.name.trim()]);
    if (data.description !== prev.description)
      changes.push(["edicion", "Descripción", prev.description, data.description]);
    if (data.imageUrl !== prev.imageUrl)
      changes.push(["edicion", "Foto", prev.imageUrl ? "sí" : "no", data.imageUrl ? "sí" : "no"]);
    if (data.available !== prev.available)
      changes.push([
        "estado",
        "Disponible",
        prev.available ? "sí" : "no",
        data.available ? "sí" : "no",
      ]);
    for (const [action, field, before, after] of changes)
      await logAudit({
        businessId: business.id,
        actorKind: kind,
        actorName: actor,
        action,
        target: data.name.trim(),
        field,
        before,
        after,
      });

    return rowToItem(row as Record<string, unknown>);
  });

export const ownerDeleteItem = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ token, id: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const { requireOwnerCtx, requireFeature, logAudit } = await import("./menus.server");
    const { business, actor, kind } = await requireOwnerCtx(data.token);
    requireFeature(business, "catalog_manage");
    requireFeature(business, "delete_items");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prev } = await supabaseAdmin
      .from("menu_items")
      .select("name")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("menu_items")
      .delete()
      .eq("id", data.id)
      .eq("business_id", business.id);
    if (error) throw new Error(error.message);
    await logAudit({
      businessId: business.id,
      actorKind: kind,
      actorName: actor,
      action: "eliminacion",
      target: String((prev as { name?: string } | null)?.name ?? "Producto"),
      field: "Eliminó el producto",
    });
    return { ok: true as const };
  });


async function ownerTeamContext(accessToken:string) {
  const auth=await import("./menus.server");
  const context=await auth.requireOwnerCtx(accessToken);
  if(context.kind!=="dueno")throw new Error("Solo el propietario puede administrar su equipo.");
  auth.requireFeature(context.business,"manage_team");
  const {opsDB}=await import("@/lib/workspace/operations.server");
  return {business:context.business,db:opsDB(),auth};
}

export const ownerTeamLoad = createServerFn({method:"POST"})
  .validator((v:unknown)=>z.object({token}).parse(v))
  .handler(async({data})=>{
    const {business,db}=await ownerTeamContext(data.token);
    const result=await db.from("menu_admins").select("id,name,username,suspended,delegated_features")
      .eq("business_id",business.id).order("name");
    if(result.error)throw new Error("No se pudo consultar el equipo.");
    return result.data as {id:string;name:string;username:string|null;suspended:boolean;delegated_features:Partial<OwnerData["features"]>|null}[];
  });

export const ownerTeamSave = createServerFn({method:"POST"})
  .validator((v:unknown)=>z.object({token,id:z.string().uuid().optional(),
    name:z.string().trim().min(2).max(60),username:z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/),
    features:z.record(z.string(),z.boolean()),suspended:z.boolean().default(false),
  }).parse(v))
  .handler(async({data})=>{
    const {business,db,auth}=await ownerTeamContext(data.token);
    const {effectiveCollaboratorFeatures}=await import("./types");
    const payload={name:data.name,username:data.username,suspended:data.suspended,
      delegated_features:effectiveCollaboratorFeatures(business.features,data.features)};
    if(data.id){
      const result=await db.from("menu_admins").update(payload).eq("business_id",business.id).eq("id",data.id).select("id").single();
      if(result.error)throw new Error("No se pudo actualizar el colaborador.");
      return {username:`${business.slug}/${data.username}`,password:""};
    }
    // The existing sign-in resolves the tenant before looking for a teammate.
    const salt=auth.randomSalt();
    const password=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
    const result=await db.from("menu_admins").insert({...payload,business_id:business.id,
      access_salt:salt,access_hash:await auth.hashPassword(password,salt),access_temp:true,
      credentials_issued_at:new Date().toISOString()});
    if(result.error)throw new Error("No se pudo agregar el colaborador. Verifica que el usuario sea único en la tienda.");
    const activated=await db.from("menu_businesses").update({multi_admin:true}).eq("id",business.id);
    if(activated.error)throw new Error("El equipo quedó pendiente de activación.");
    return {username:`${business.slug}/${data.username}`,password};
  });
