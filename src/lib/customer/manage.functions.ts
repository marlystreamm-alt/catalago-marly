import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ProtectedDeliveryPrivate } from "@/lib/deliveries/types";
const auth = z.object({
  ownerToken: z.string().max(500).optional(),
  code: z.string().max(200).optional(),
});
async function context(data: z.infer<typeof auth>) {
  const s = await import("@/lib/workspace/operations.server");
  if (data.ownerToken) {
    const c = await (await import("./customer.server")).customerOwner(data.ownerToken);
    return { business: c.business.id as string | null, s };
  }
  await (await import("@/lib/notify/notify.server")).requireAdminCode(data.code || "");
  return { business: null as string | null, s };
}
async function account(ctx: Awaited<ReturnType<typeof context>>, id: string) {
  let q = ctx.s.opsDB().from("ma2_customer_accounts").select("*").eq("id", id);
  q = ctx.business ? q.eq("business_id", ctx.business) : q.is("business_id", null);
  const r = await q.maybeSingle();
  if (r.error || !r.data) throw new Error("Cliente no disponible en esta tienda");
  return r.data;
}
export const customerManageLoad = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.parse(v))
  .handler(async ({ data }) => {
    const ctx = await context(data);
    let q = ctx.s
      .opsDB()
      .from("ma2_customer_accounts")
      .select("id,client_id,email,active,must_change,price_tier")
      .order("created_at", { ascending: false })
      .limit(200);
    q = ctx.business ? q.eq("business_id", ctx.business) : q.is("business_id", null);
    const r = await q;
    if (r.error) throw new Error("No se pudieron cargar los clientes");
    const ids = (r.data || []).map((a: any) => a.client_id);
    const e = ids.length
      ? await ctx.s
          .opsDB()
          .from("ma2_wallet_entries")
          .select("client_id,amount_cents,kind")
          .in("client_id", ids)
      : { data: [], error: null };
    if (e.error) throw new Error("No se pudieron cargar los saldos");
    const records = await ctx.s.readRecords();
    return {
      accounts: (r.data || []).map((a: any) => ({
        ...a,
        name: records.find((c) => c.id === a.client_id)?.title || "Cliente",
        balance:
          (e.data || [])
            .filter(
              (v: any) => v.client_id === a.client_id && !["credit", "repayment"].includes(v.kind),
            )
            .reduce((n: number, v: any) => n + Number(v.amount_cents), 0) / 100,
      })) as {
        id: string;
        client_id: string;
        name: string;
        email: string;
        active: boolean;
        must_change: boolean;
        balance: number;
        price_tier: "retail" | "reseller";
      }[],
      requests: records
        .filter(
          (r) =>
            ids.includes(r.data.clientId) &&
            ["reports", "questions", "requests"].includes(r.module),
        )
        .map((r) => ({
          id: r.id,
          version: r.version,
          title: r.title,
          status: r.status,
          module: r.module,
          clientId: r.data.clientId,
          orderId: String(r.data.orderId || ""),
          purchaseTitle: String(r.data.purchaseTitle || ""),
          message: r.data.message || "",
          reply: r.data.reply || "",
        })),
    };
  });
export const customerOwnerPurchases = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({ ownerToken: z.string().min(10).max(500) }).parse(value))
  .handler(async ({ data }) => {
    const { business } = await (await import("./customer.server")).customerOwner(data.ownerToken);
    const { opsDB } = await import("@/lib/workspace/operations.server");
    const result = await opsDB().from("ma2_customer_orders")
      .select("id,title,amount_cents,created_at")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(100);
    if (result.error) throw new Error("No se pudieron cargar las compras de la tienda");
    return (result.data ?? []) as {
      id: string;
      title: string;
      amount_cents: number;
      created_at: string;
    }[];
  });

/** Main-shop customer history: metadata only, never passwords or delivery tokens. */
export const mainClientHistory = createServerFn({method:"POST"})
  .validator((v:unknown)=>z.object({code:z.string().min(4).max(200)}).parse(v))
  .handler(async({data})=>{
    const ctx=await context(data),db=ctx.s.opsDB();
    const page=async(build:(from:number)=>PromiseLike<{data:any[]|null;error:unknown}>)=>{const rows:any[]=[];for(let from=0;;from+=1000){const result=await build(from);if(result.error)throw new Error("No se pudo cargar el historial de clientes");rows.push(...(result.data||[]));if((result.data?.length||0)<1000)return rows;}};
    const [accounts,purchases,stock,released,orders]=await Promise.all([
      page(from=>db.from("ma2_customer_accounts").select("id,client_id,email,active,must_change,price_tier,activation_pending").is("business_id",null).order("id").range(from,from+999)),
      page(from=>db.from("ma2_customer_orders").select("id,client_id,stock_id,title,amount_cents,expires_on,created_at").is("business_id",null).order("id").range(from,from+999)),
      page(from=>db.from("stock_items").select("id,platform,account_type,client_whatsapp,client_name,delivered_on,expires_on,sale_price,related_order_id,status").is("business_id",null).not("delivered_on","is",null).order("id").range(from,from+999)),
      page(from=>db.from("ma2_released_stock_sales").select("id,stock_id,platform,account_type,client_whatsapp,client_name,delivered_on,expires_on,sale_price").is("business_id",null).order("id").range(from,from+999)),
      page(from=>db.from("cyberdocs_orders").select("id,source_key,client_name,whatsapp,contact_label,contact_value,service_name,status,stock_item_id,notification_order_id,assigned_at,delivered_on,expires_on,finalized_at,created_at").order("id").range(from,from+999)),
    ]);
    const replacements:any[]=[];
    for(let i=0;i<purchases.length;i+=100){const result=await db.from("ma2_report_replacements").select("purchase_id,report_id,replacement_stock_id,created_at").in("purchase_id",purchases.slice(i,i+100).map(p=>p.id));if(result.error)throw new Error("No se pudo cargar el historial de reposiciones");replacements.push(...(result.data||[]));}
    return {accounts,purchases,stock,released,orders:orders.map(({contact_label,contact_value,...o})=>({...o,whatsapp:o.whatsapp||(String(contact_label).toLowerCase()==="whatsapp"?contact_value:"")})),replacements};
  });
export const customerContactTier = createServerFn({method:"POST"})
  .validator((v:unknown)=>auth.extend({clientId:z.string().uuid(),tier:z.enum(["retail","reseller"])}).parse(v))
  .handler(async ({data})=>{
    const ctx=await context(data);
    if(ctx.business || data.ownerToken) throw new Error("Solo MA² puede cambiar esta tarifa");
    const contact=await ctx.s.readRecord(data.clientId);
    if(contact.module!=="clients" || (contact.data.shopId && contact.data.shopId!=="main")) throw new Error("Cliente no disponible");
    await saveContactTier(ctx,contact.id,data.tier);
    return {ok:true};
  });
async function saveContactTier(ctx:Awaited<ReturnType<typeof context>>,clientId:string,tier:"retail"|"reseller"){
  const result=await ctx.s.opsDB().from("ma2_ops_records").update({price_tier:tier}).eq("id",clientId).eq("module","clients").is("archived_at",null).select("id").maybeSingle();
  if(result.error || !result.data) throw new Error("No se pudo guardar el tipo de cliente");
}
export const customerManageTier = createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({accountId:z.string().uuid(),tier:z.enum(["retail","reseller"])}).parse(v)).handler(async({data})=>{
  const ctx=await context(data);if(ctx.business||data.ownerToken) throw new Error("Solo MA² puede administrar estas tarifas");
  const a=await account(ctx,data.accountId);
  await saveContactTier(ctx,a.client_id,data.tier);return {ok:true};
});
export const customerManageCredit = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth
      .extend({
        accountId: z.string().uuid(),
        amount: z
          .number()
          .positive()
          .max(1000000)
          .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001),
        note: z.string().trim().min(3).max(400),
        requestId: z.string().uuid(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data),
      a = await account(ctx, data.accountId);
    const r = await ctx.s.opsDB().rpc("ma2_wallet_post", {
      p_client: a.client_id,
      p_amount: Math.round(data.amount * 100),
      p_kind: "recharge",
      p_note: data.note,
      p_request: data.requestId,
    });
    if (r.error) throw new Error("No se pudo acreditar. Actualiza el saldo antes de reintentar");
    return { ok: true };
  });
export const customerManageReset = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.extend({ accountId: z.string().uuid() }).parse(v))
  .handler(async ({ data }) => {
    const ctx = await context(data),
      a = await account(ctx, data.accountId),
      p = await import("./password.server"),
      salt = p.customerSalt(),
      password = "MA2-" + crypto.randomUUID().replaceAll("-", "").slice(0, 20);
    if (a.activation_pending) throw new Error("El cliente debe activar su acceso por correo");
    const r = await ctx.s
      .opsDB()
      .from("ma2_customer_accounts")
      .update({ salt, password_hash: await p.customerHash(password, salt), must_change: true })
      .eq("id", a.id)
      .eq("password_hash", a.password_hash)
      .select("id")
      .maybeSingle();
    if (r.error || !r.data) throw new Error("La cuenta cambió. Actualiza antes de continuar");
    const revoke = await ctx.s
      .opsDB()
      .from("ma2_customer_sessions")
      .delete()
      .eq("account_id", a.id);
    if (revoke.error)
      throw new Error("No se pudieron cerrar las sesiones. Reintenta la recuperación");
    return { password };
  });
export const customerManageInvite = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth
      .extend({
        clientId: z.string().uuid(),
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data),
      client = await ctx.s.readRecord(data.clientId);
    if (
      client.module !== "clients" ||
      client.status !== "active" ||
      (ctx.business
        ? client.data.shopId !== ctx.business
        : Boolean(client.data.shopId && client.data.shopId !== "main"))
    )
      throw new Error("Cliente no disponible en esta tienda");
    const p = await import("./password.server"),
      salt = p.customerSalt(),
      password = "MA2-" + crypto.randomUUID().replaceAll("-", "").slice(0, 20);
    const r = await ctx.s
      .opsDB()
      .from("ma2_customer_accounts")
      .insert({
        client_id: client.id,
        business_id: ctx.business,
        email: data.email,
        salt,
        password_hash: await p.customerHash(password, salt),
        must_change: true,
      });
    if (r.error)
      throw new Error(
        "El cliente o correo ya tienen acceso. Usa Recuperar acceso para una cuenta existente",
      );
    return { password };
  });

export const customerManageVerifyInvite = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth
      .extend({
        clientId: z.string().uuid(),
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data),
      client = await ctx.s.readRecord(data.clientId);
    if (
      client.module !== "clients" ||
      client.status !== "active" ||
      (ctx.business
        ? client.data.shopId !== ctx.business
        : Boolean(client.data.shopId && client.data.shopId !== "main"))
    )
      throw new Error("Cliente no disponible en esta tienda");
    if (ctx.business) throw new Error("La activación por correo corresponde a Mi tienda MA²");
    const { CUSTOMER_IDENTITY_CALLBACK, eligibleIdentityEmail } = await import("./identity-policy");
    if (!eligibleIdentityEmail(data.email, (await import("./main-admin.server")).mainAdminEmail())) {
      throw new Error("El correo no está disponible para activar clientes");
    }
    const contacts = await ctx.s.readRecords("clients");
    const registeredEmail = client.data.email?.trim().toLowerCase();
    if ((registeredEmail && registeredEmail !== data.email) || contacts.some(record =>
      record.id !== client.id && (!record.data.shopId || record.data.shopId === "main") &&
      record.data.email?.trim().toLowerCase() === data.email
    )) throw new Error("Revisa el correo registrado y los contactos que lo utilizan antes de autorizar");

    const db = ctx.s.opsDB();
    const current = await db.from("ma2_customer_accounts")
      .select("email,active,activation_pending").eq("client_id", client.id).maybeSingle();
    if (current.error) throw new Error("No se pudo comprobar el acceso del cliente");
    if (current.data && (!current.data.activation_pending || !current.data.active || current.data.email !== data.email)) {
      throw new Error("La ficha ya tiene acceso asignado. Revisa la cuenta existente");
    }
    await (await import("./customer.server")).customerThrottle("admin-activation-mail", data.email, 3);
    if (!current.data) {
      const p = await import("./password.server");
      const salt = p.customerSalt();
      const result = await db.from("ma2_customer_accounts").insert({
        client_id: client.id,
        email: data.email,
        salt,
        password_hash: await p.customerHash(crypto.randomUUID() + crypto.randomUUID(), salt),
        must_change: true,
        activation_pending: true,
      });
      if (result.error) throw new Error("No se pudo autorizar. Revisa si el correo ya está asignado a otro cliente");
    }
    const sent = await db.auth.signInWithOtp({
      email: data.email,
      options: { shouldCreateUser: true, emailRedirectTo: CUSTOMER_IDENTITY_CALLBACK },
    });
    if (sent.error) throw new Error("La ficha quedó autorizada. Reintenta el envío del correo.");
    return { ok: true };
  });
export const customerManageReply = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth
      .extend({
        id: z.string().uuid(),
        version: z.number().int(),
        reply: z.string().max(2000),
        status: z.enum(["pending", "in_progress", "resolved", "completed", "cancelled"]),
        temporaryReplacement: z.object({
          platform: z.string().trim().min(2).max(120),
          username: z.string().trim().min(1).max(200),
          password: z.string().min(1).max(200),
          pin: z.string().trim().max(30).optional(),
        }).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data),
      r = await ctx.s.readRecord(data.id);
    if (!["reports", "questions", "requests"].includes(r.module))
      throw new Error("Solicitud no disponible");
    let q = ctx.s
      .opsDB()
      .from("ma2_customer_accounts")
      .select("id")
      .eq("client_id", r.data.clientId);
    q = ctx.business ? q.eq("business_id", ctx.business) : q.is("business_id", null);
    const a = await q.maybeSingle();
    if (a.error || !a.data || r.version !== data.version)
      throw new Error("Solicitud no disponible o modificada");

    let temporaryAccess: { link: string; accessPassword: string; expiresAt: string } | undefined;
    let reply = data.reply.trim();
    if (data.temporaryReplacement) {
      if (ctx.business || data.ownerToken || r.module !== "reports")
        throw new Error("La reposición temporal solo está disponible para reportes de MA²");
      if (!["pending", "in_progress"].includes(r.status))
        throw new Error("El reporte ya fue cerrado; no se puede crear una reposición temporal");
      if (r.data.shopId && r.data.shopId !== "main")
        throw new Error("La reposición temporal solo está disponible para clientes de Martgor");

      const orderId = String(r.data.orderId || "");
      if (!orderId) throw new Error("Vincula el reporte con una compra antes de crear la reposición temporal");
      const db = ctx.s.opsDB();
      const purchase = await db.from("ma2_customer_orders")
        .select("id,client_id,created_at,expires_on")
        .eq("id", orderId)
        .eq("client_id", r.data.clientId)
        .is("business_id", null)
        .maybeSingle();
      if (purchase.error || !purchase.data?.created_at)
        throw new Error("No se pudo verificar la compra asociada al reporte");

      const today = (await import("@/lib/stock/duration")).businessToday();
      const purchaseDay = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Monterrey", year: "numeric", month: "2-digit", day: "2-digit",
      }).format(new Date(purchase.data.created_at));
      const ageDays = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${purchaseDay}T12:00:00Z`)) / 86400000);
      if (!Number.isFinite(ageDays) || ageDays < 0)
        throw new Error("No se pudo validar la fecha de compra");
      if (ageDays > 18) {
        if (ageDays <= 25)
          throw new Error("Los días 19–25 requieren revisión para posible saldo de garantía; no se crea reposición temporal");
        throw new Error("La garantía de 25 días ya venció");
      }
      if (purchase.data.expires_on && String(purchase.data.expires_on) < today)
        throw new Error("La compra ya venció; no se puede crear una reposición temporal");

      const client = await ctx.s.readRecord(r.data.clientId);
      if (client.module !== "clients" || client.status !== "active" ||
          (client.data.shopId && client.data.shopId !== "main"))
        throw new Error("Cliente no disponible para la reposición temporal");

      const ds = await import("@/lib/deliveries/deliveries.server");
      const { purchaseRecordId } = await import("./purchase-identity.server");
      const deliveryId = purchaseRecordId("document", r.id, "temporary-replacement");
      const loadExisting = async () => {
        const found = await db.from("notification_log").select("detail,status")
          .eq("id", deliveryId).eq("channel", "protected_delivery").maybeSingle();
        if (found.error) throw new Error("No se pudo consultar la entrega temporal");
        if (!found.data) return null;
        const saved = await ds.decryptPayload<ProtectedDeliveryPrivate>(String(found.data.detail || ""));
        if (found.data.status !== "active" || saved.status !== "active" || Date.parse(saved.expiresAt) <= Date.now())
          throw new Error("La reposición temporal de este reporte ya venció o fue revocada");
        return saved;
      };

      let payload = await loadExisting();
      if (!payload) {
        const now = new Date().toISOString();
        const token = ds.randomToken();
        const accessPassword = ds.randomToken().slice(0, 12);
        const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
        const created: ProtectedDeliveryPrivate = {
          id: deliveryId,
          createdAt: now,
          updatedAt: now,
          platform: data.temporaryReplacement.platform,
          client: client.title,
          whatsapp: String(client.data.whatsapp || ""),
          username: data.temporaryReplacement.username,
          password: data.temporaryReplacement.password,
          link: "",
          notes: data.temporaryReplacement.pin
            ? `Perfil / PIN: ${data.temporaryReplacement.pin}`
            : "Reposición temporal · vence en 3 días",
          images: [],
          attachment: null,
          expiresAt,
          maxViews: null,
          viewCount: 0,
          lastViewedAt: null,
          status: "active",
          imageCount: 0,
          protectedWithPassword: true,
          history: [{ at: now, kind: "created", detail: "Reposición temporal de 3 días · fuera del inventario general" }],
          accessPassword,
          token,
        };
        const inserted = await db.from("notification_log").insert({
          id: deliveryId,
          channel: "protected_delivery",
          kind: "delivery",
          attempt: 0,
          status: "active",
          detail: await ds.encryptPayload(created),
        });
        if (inserted.error) {
          if (inserted.error.code !== "23505") throw new Error("No se pudo guardar la reposición temporal protegida");
          payload = await loadExisting();
          if (!payload) throw new Error("No se pudo recuperar la reposición temporal");
        } else {
          payload = created;
        }
      }

      const link = `https://martgor.shop/e/${deliveryId}?t=${encodeURIComponent(payload.token)}`;
      const expectedNotes = data.temporaryReplacement.pin
        ? `Perfil / PIN: ${data.temporaryReplacement.pin}`
        : "Reposición temporal · vence en 3 días";
      if (payload.platform !== data.temporaryReplacement.platform ||
          payload.username !== data.temporaryReplacement.username ||
          payload.password !== data.temporaryReplacement.password ||
          payload.notes !== expectedNotes)
        throw new Error("Ya existe una reposición temporal activa para este reporte con otros datos; no se reemplazó");
      if (r.data.deliveryUrl && r.data.deliveryUrl !== link)
        throw new Error("Este reporte ya tiene otra entrega protegida; no se reemplazó el enlace existente");
      const expiresLabel = new Intl.DateTimeFormat("es-MX", {
        timeZone: "America/Monterrey", dateStyle: "medium", timeStyle: "short",
      }).format(new Date(payload.expiresAt));
      const temporaryMessage = `Reposición temporal disponible hasta ${expiresLabel}. Enlace: ${link}. Contraseña del documento: ${payload.accessPassword}. No modifica el inventario ni el saldo.`;
      reply = r.data.deliveryUrl === link
        ? (reply || temporaryMessage)
        : [reply, temporaryMessage].filter(Boolean).join("\n\n");
      temporaryAccess = { link, accessPassword: payload.accessPassword, expiresAt: payload.expiresAt };
    }

    await ctx.s.changeRecord(r, {
      status: data.status,
      data: {
        ...r.data,
        reply,
        ...(temporaryAccess ? {
          deliveryUrl: temporaryAccess.link,
          temporaryReplacementExpiresAt: temporaryAccess.expiresAt,
        } : {}),
      },
    });
    if(!ctx.business && ((r.module==="reports" && data.status==="resolved") || (r.module==="requests" && ["completed","cancelled"].includes(data.status)))){
      await ctx.s.opsDB().from("orders").update({status:"atendido",attended_at:new Date().toISOString()}).eq("id",r.id).eq("catalog_id",r.module==="reports"?"customer-report":"customer-request");
    }
    return { ok: true, temporaryReplacement: temporaryAccess };
  });
export const customerManageActive = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth.extend({ accountId: z.string().uuid(), active: z.boolean() }).parse(v),
  )
  .handler(async ({ data }) => {
    const ctx = await context(data),
      a = await account(ctx, data.accountId);
    const r = await ctx.s
      .opsDB()
      .from("ma2_customer_accounts")
      .update({ active: data.active })
      .eq("id", a.id);
    if (r.error) throw new Error("No se pudo actualizar el acceso");
    if (!data.active) {
      const d = await ctx.s.opsDB().from("ma2_customer_sessions").delete().eq("account_id", a.id);
      if (d.error) throw new Error("Acceso suspendido, pero no se pudieron cerrar sus sesiones");
    }
    return { ok: true };
  });

export const customerManageGenerateAccess = createServerFn({method:"POST"})
 .validator((v:unknown)=>z.object({code:z.string().min(4).max(200),clientId:z.string().uuid(),email:z.string().trim().email().max(160).optional()}).parse(v))
 .handler(async({data})=>{
  const ctx=await context(data),client=await ctx.s.readRecord(data.clientId),db=ctx.s.opsDB();
  if(client.module!=="clients"||client.status!=="active"||(client.data.shopId&&client.data.shopId!=="main"))throw Error("Cliente no disponible");
  const existing=await db.from("ma2_customer_accounts").select("id").eq("client_id",client.id).maybeSingle();
  if(existing.error||existing.data)throw Error("El cliente ya tiene acceso o no se pudo verificar");
  const {GENERATED_ACCESS_WORDS}=await import("./identity-policy");
  const {randomInt,randomBytes}=await import("node:crypto");
  const p=await import("./password.server"),salt=p.customerSalt(),password="MA2-"+randomBytes(16).toString("hex");
  const hash=await p.customerHash(password,salt);
  if (data.email) {
   const email = data.email.toLowerCase();
   const { eligibleIdentityEmail } = await import("./identity-policy");
   if (!eligibleIdentityEmail(email, (await import("./main-admin.server")).mainAdminEmail()))
    throw Error("Este correo está reservado. Escribe otro correo del cliente.");
   const result = await db.from("ma2_customer_accounts").insert({
    client_id:client.id,business_id:null,email,salt,password_hash:hash,must_change:true,active:true,
   }).select("id").single();
   if (result.error?.code === "23505") throw Error("Ese correo o cliente ya tiene acceso. Revisa la cuenta existente.");
   if (result.error || !result.data) throw Error("No se pudo activar el acceso del cliente.");
   return {id:String(result.data.id),email,password,reference:client.clientReference||""};
  }
  for(let i=0;i<20;i++){
   const email=GENERATED_ACCESS_WORDS[randomInt(GENERATED_ACCESS_WORDS.length)]+String(randomInt(1000)).padStart(3,"0")+"@martgor.shop";
   if(email===(await import("./main-admin.server")).mainAdminEmail())continue;
   const result=await db.from("ma2_customer_accounts").insert({client_id:client.id,business_id:null,email,salt,password_hash:hash,must_change:true,active:true}).select("id").single();
   if(!result.error&&result.data)return {id:String(result.data.id),email,password,reference:client.clientReference||""};
   if(result.error?.code!=="23505")throw Error("No se pudo generar el acceso");
   const check=await db.from("ma2_customer_accounts").select("id").eq("client_id",client.id).maybeSingle();
   if(check.error||check.data)throw Error("El cliente ya tiene acceso");
  }
  throw Error("No se encontró un correo disponible. Intenta nuevamente");
 });

export const customerManageGenerateNewAccess = createServerFn({method:"POST"})
 .validator((v:unknown)=>z.object({code:z.string().min(4).max(200)}).parse(v))
 .handler(async({data})=>{
  const ctx=await context(data),db=ctx.s.opsDB();
  const {GENERATED_ACCESS_WORDS}=await import("./identity-policy");
  const {randomInt,randomBytes}=await import("node:crypto");
  const {encryptPayload}=await import("@/lib/deliveries/deliveries.server");
  const p=await import("./password.server"),salt=p.customerSalt(),password="MA2-"+randomBytes(16).toString("hex");
  const hash=await p.customerHash(password,salt);
  const adminEmail=(await import("./main-admin.server")).mainAdminEmail();
  for(let i=0;i<20;i++){
   const alias=GENERATED_ACCESS_WORDS[randomInt(GENERATED_ACCESS_WORDS.length)]+String(randomInt(1000)).padStart(3,"0"),email=alias+"@martgor.shop";
   if(email===adminEmail)continue;
   const result=await db.rpc("ma2_customer_register",{p_business:null,p_email:email,p_hash:hash,p_salt:salt,p_name:alias,p_payload:await encryptPayload({email,shopId:"main"})});
   if(!result.error&&result.data){
    const linked=await db.from("ma2_customer_accounts").select("client_id").eq("email",email).is("business_id",null).maybeSingle();
    const ref=linked.data?await db.from("ma2_ops_records").select("client_reference").eq("id",linked.data.client_id).maybeSingle():null;
    return {id:String(result.data),email,password,reference:String(ref?.data?.client_reference||"")};
   }
   if(result.error?.code!=="23505")throw Error("No se pudo generar el acceso");
  }
  throw Error("No se encontró un correo disponible. Intenta nuevamente");
 });
