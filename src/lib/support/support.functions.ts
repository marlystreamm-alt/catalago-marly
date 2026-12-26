import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { providerWarrantyEnd, sameProvider } from "./provider-report";

const admin = z.object({ code: z.string().min(4) });
const caseAuth = admin.extend({ caseId: z.string().uuid() });
const evidenceTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
export type SupportEvidenceType = (typeof evidenceTypes)[number];

async function access(code: string) {
  const { requireAdminCode } = await import("@/lib/notify/notify.server");
  await requireAdminCode(code);
  return import("@/lib/workspace/operations.server");
}

export const supportTargets = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    admin
      .extend({
        clientId: z.string().uuid().optional(),
        provider: z.string().max(160).optional(),
        stockId: z.string().uuid().optional(),
        replacement: z.boolean().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const db = ops.opsDB();
    let phone = "";
    let purchases = new Set<string>();
    if (data.clientId) {
      const client = await ops.readRecord(data.clientId);
      if (client.module !== "clients" || (client.data.shopId && client.data.shopId !== "main"))
        throw new Error("Cliente no disponible.");
      const { phoneNumber } = await import("@/lib/workspace/model");
      const number = phoneNumber(client.data.whatsapp || "");
      const contacts = await ops.readRecords("clients");
      if (
        number &&
        contacts.filter(
          (c) =>
            (!c.data.shopId || c.data.shopId === "main") &&
            phoneNumber(c.data.whatsapp || "") === number,
        ).length === 1
      )
        phone = number;
      const result = await db
        .from("ma2_customer_orders")
        .select("id")
        .eq("client_id", client.id)
        .is("business_id", null);
      if (result.error) throw new Error("No se pudo consultar las cuentas del cliente.");
      purchases = new Set((result.data || []).map((r: { id: string }) => r.id));
    }
    const choices: { id: string; version: string; label: string }[] = [];
    const { phoneNumber } = await import("@/lib/workspace/model");
    for (let from = 0; ; from += 500) {
      let query = db
        .from("stock_items")
        .select(
          "id,platform,account_type,provider,client_name,client_whatsapp,related_order_id,status,updated_at",
        )
        .is("business_id", null)
        .neq("account_type", "split_parent")
        .order("platform")
        .order("id")
        .range(from, from + 499);
      if (data.stockId) query = query.eq("id", data.stockId);
      if (data.replacement) query = query.not("delivered_on", "is", null);
      const result = await query;
      if (result.error) throw new Error("No se pudo consultar el inventario.");
      for (const item of result.data || []) {
        if (data.provider && !sameProvider(item.provider, data.provider)) continue;
        if (
          data.clientId &&
          !purchases.has(item.related_order_id) &&
          (!phone || phoneNumber(item.client_whatsapp || "") !== phone)
        )
          continue;
        choices.push({
          id: item.id,
          version: item.updated_at,
          label:
            [item.platform, item.account_type, item.client_name].filter(Boolean).join(" · ") +
            " · " +
            item.id.slice(-6),
        });
      }
      if ((result.data || []).length < 500) break;
    }
    return choices;
  });

export const supportCreate = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    admin
      .extend({
        stockId: z.string().uuid(),
        version: z.string().min(5).max(100),
        failure: z.string().trim().min(3).max(1000),
        failedOn: z.string().date(),
        notes: z.string().trim().max(3000),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const db = ops.opsDB();
    const { businessToday } = await import("@/lib/stock/duration");
    if (data.failedOn > businessToday())
      throw new Error("La fecha de falla no puede estar en el futuro.");
    const result = await db
      .from("stock_items")
      .select("*")
      .eq("id", data.stockId)
      .is("business_id", null)
      .maybeSingle();
    if (result.error || !result.data) throw new Error("Cuenta no disponible.");
    if (result.data.support_case_id) return { id: String(result.data.support_case_id) };
    const { rowToStock, listStockHistory } = await import("@/lib/stock/stock.server");
    const item = await rowToStock(result.data);
    let parent;
    if (item.parentStockId) {
      const root = await db
        .from("stock_items")
        .select("*")
        .eq("id", item.parentStockId)
        .is("business_id", null)
        .maybeSingle();
      if (root.error || !root.data)
        throw new Error("No se pudo identificar la cuenta principal del perfil.");
      parent = await rowToStock(root.data);
    }
    const providerName = parent?.provider || item.provider;
    const [records, customerWarrantyDays] = await Promise.all([
      ops.readRecords("providers"), customerWarrantyDaysForStock(ops, item),
    ]);
    const providers = records.filter(provider => sameProvider(provider.title, providerName));
    const provider = providers.length === 1 ? providers[0] : undefined;
    const clientPhone = item.clientWhatsapp;
    const warrantyStart = provider?.data.warrantyStart;
    const warrantyUntil = providerWarrantyEnd(
      warrantyStart === "Compra"
        ? (parent?.acquiredOn || item.acquiredOn)
        : warrantyStart === "Entrega"
          ? item.deliveredOn
          : null,
      provider?.data.warrantyDays,
    );
    const payload = {
      platform: item.platform,
      accountType: item.accountType,
      provider: providerName,
      clientName: item.clientName,
      supportClientPhone: clientPhone,
      providerId: provider?.id || "",
      providerPhone: provider?.data.whatsapp || "",
      warrantyUntil,
      failure: data.failure,
      failedOn: data.failedOn,
      reportedOn: businessToday(),
      customerWarrantyDaysAtReport: String(customerWarrantyDays),
      notes: data.notes,
    };
    const crypto = await import("@/lib/deliveries/deliveries.server");
    const response = await db.rpc("ma2_create_stock_support", {
      p_stock: item.id,
      p_version: data.version,
      p_case: globalThis.crypto.randomUUID(),
      p_title: [item.platform, item.accountType].filter(Boolean).join(" · ").slice(0, 160),
      p_payload: await crypto.encryptPayload(payload),
      p_snapshot: await crypto.encryptPayload({
        ...item,
        warranty: provider?.data.notes || "",
        originalHistory: await listStockHistory(item.id, null),
        ...(parent
          ? {
              username: parent.username,
              password: parent.password,
              panelUrl: parent.panelUrl,
              panelUsername: parent.panelUsername,
              panelPassword: parent.panelPassword,
            }
          : {}),
      }),
    });
    if (response.error) throw new Error(response.error.message || "No se pudo reportar.");
    return { id: String(response.data) };
  });

export const supportDetails = createServerFn({ method: "POST" })
  .validator((v: unknown) => caseAuth.parse(v))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (!report.supportStockId || report.module !== "reports")
      throw new Error("Reporte no disponible.");
    const db = ops.opsDB();
    const [result, files] = await Promise.all([
      db
        .from("notification_log")
        .select("detail")
        .eq("channel", "support_snapshot:" + report.id)
        .maybeSingle(),
      db
        .from("notification_log")
        .select("id,kind,created_at")
        .eq("channel", "support_evidence:" + report.id)
        .order("created_at"),
    ]);
    if (result.error || !result.data || files.error)
      throw new Error("No se pudieron consultar los datos del reporte.");
    const { decryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const { listStockHistory } = await import("@/lib/stock/stock.server");
    const snapshot = await decryptPayload<
      import("@/lib/stock/types").StockItem & {
        warranty: string;
        originalHistory?: Awaited<ReturnType<typeof listStockHistory>>;
      }
    >(result.data.detail);
    return {
      snapshot,
      evidence: files.data as { id: string; kind: string; created_at: string }[],
      history: snapshot.originalHistory ?? (await listStockHistory(report.supportStockId, null)),
    };
  });

export const supportSaveEvidence = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    caseAuth
      .extend({
        fileId: z.string().uuid(),
        name: z.string().trim().min(1).max(160),
        type: z.enum(evidenceTypes),
        contents: z.string().max(4_200_000),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (!report.supportStockId || report.module !== "reports")
      throw new Error("Reporte no disponible.");
    const prefix = "data:" + data.type + ";base64,";
    if (
      !data.contents.startsWith(prefix) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data.contents.slice(prefix.length))
    )
      throw new Error("El formato del archivo no coincide.");
    const { encryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const result = await ops
      .opsDB()
      .from("notification_log")
      .upsert(
        {
          id: data.fileId,
          channel: "support_evidence:" + report.id,
          kind: data.name,
          status: "active",
          detail: await encryptPayload({
            type: data.type,
            contents: data.contents,
            name: data.name,
          }),
        },
        { onConflict: "id", ignoreDuplicates: true },
      );
    if (result.error) throw new Error("No se pudo guardar el archivo.");
    return { ok: true as const };
  });

export const supportOpenEvidence = createServerFn({ method: "POST" })
  .validator((v: unknown) => caseAuth.extend({ fileId: z.string().uuid() }).parse(v))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const result = await ops
      .opsDB()
      .from("notification_log")
      .select("detail")
      .eq("channel", "support_evidence:" + data.caseId)
      .eq("id", data.fileId)
      .maybeSingle();
    if (result.error || !result.data) throw new Error("Archivo no disponible.");
    const { decryptPayload } = await import("@/lib/deliveries/deliveries.server");
    return decryptPayload<{ name: string; type: string; contents: string }>(result.data.detail);
  });

const actions = {
  client_replace: "Reemplazo por entregar",
  client_solve: "Solucionada para el cliente",
  client_replacement_sent: "Reemplazo entregado",
  review: "En revisión",
  need_info: "Requiere información",
  process: "En proceso",
  provider_replace: "Reemplazo de proveedor",
  provider_reject: "Garantía rechazada",
  note: "Observación agregada",
  failed: "Cerrada con cuenta bloqueada",
} as const;
export type SupportAction = keyof typeof actions;

export const supportUpdate = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    caseAuth
      .extend({
        action: z.enum([
          "client_replace",
          "client_solve",
          "client_replacement_sent",
          "review",
          "need_info",
          "process",
          "provider_replace",
          "provider_reject",
          "note",
          "failed",
        ]),
        note: z.string().trim().max(3000).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (!report.supportStockId || report.module !== "reports")
      throw new Error("Reporte no disponible.");
    if (data.action === "client_solve" && report.data.replacementDocumentId)
      throw new Error(
        "Ya se preparó una reposición. Cierra la cuenta original desde Más acciones.",
      );
    const previous: { at: string; text: string; note?: string }[] = JSON.parse(
      report.data.supportEvents || "[]",
    );
    if (data.action === "client_replacement_sent" && !report.data.replacementDocumentId)
      throw new Error("Primero prepara la entrega de reemplazo.");
    const stages: Partial<Record<SupportAction, string>> = {
      review: "En revisión", need_info: "Requiere información", process: "En proceso",
      client_replace: "En proceso", client_solve: "Solucionado", client_replacement_sent: "Reemplazado", failed: "Cerrado",
    };
    const supportStage = stages[data.action];
    const label = actions[data.action];
    const payload = {
      ...report.data,
      ...(supportStage ? { supportStage } : {}),
      ...(data.action.startsWith("client_") ? { clientOutcome: label } : {}),
      ...(data.action.startsWith("provider_") ? { providerOutcome: label } : {}),
      supportEvents: JSON.stringify([
        ...previous,
        { at: new Date().toISOString(), text: label, note: data.note },
      ]),
    };
    const { encryptPayload } = await import("@/lib/deliveries/deliveries.server");
    let document: string | null = null;
    if (data.action === "failed") {
      const current = await ops
        .opsDB()
        .from("stock_items")
        .select("protected_delivery_id")
        .eq("id", report.supportStockId)
        .eq("support_case_id", report.id)
        .is("business_id", null)
        .single();
      if (current.error) throw new Error("No se pudo comprobar la entrega vinculada al reporte.");
      const { stockRevocationPayload } = await import("@/lib/stock/stock.server");
      document = await stockRevocationPayload(
        current.data.protected_delivery_id,
        "Cuenta sin servicio confirmada en Soporte",
      );
    }
    const result = await ops.opsDB().rpc("ma2_update_stock_support", {
      p_case: report.id,
      p_version: report.version,
      p_payload: await encryptPayload(payload),
      p_resolution:
        data.action === "client_solve" ? "solved" : data.action === "failed" ? "failed" : "keep",
      p_event: label,
      p_document: document,
    });
    if (result.error) throw new Error(result.error.message || "No se pudo actualizar Soporte.");
    return { ok: true as const };
  });

export const supportReplacementOptions = createServerFn({ method: "POST" })
  .validator((v: unknown) => caseAuth.parse(v))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const result = await ops
      .opsDB()
      .rpc("ma2_support_replacement_options", { p_case: data.caseId });
    if (result.error) throw new Error("No se pudieron consultar las cuentas de reemplazo.");
    return result.data as { id: string; label: string; version: string }[];
  });

async function readReplacementOriginal(
  ops: Awaited<ReturnType<typeof access>>,
  caseId: string,
) {
  const stored = await ops.opsDB()
    .from("notification_log")
    .select("detail")
    .eq("channel", "support_snapshot:" + caseId)
    .maybeSingle();
  if (stored.error || !stored.data)
    throw new Error("No se pudo consultar la vigencia de la entrega original.");
  const { decryptPayload } = await import("@/lib/deliveries/deliveries.server");
  return decryptPayload<import("@/lib/stock/types").StockItem>(stored.data.detail);
}

export const supportReplacementSummary = createServerFn({ method: "POST" })
  .validator((value: unknown) => caseAuth.parse(value))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (report.module !== "reports" || !report.supportStockId || report.status === "resolved")
      throw new Error("Reporte no disponible.");
    const { businessToday } = await import("@/lib/stock/duration");
    const original = await readReplacementOriginal(ops, report.id);
    return {
      replacementOn: businessToday(),
      expiresOn: original.expiresOn,
      warrantyUntil: report.data.warrantyUntil || null,
    };
  });

export const supportPrepareReplacement = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    caseAuth
      .extend({ note: z.string().trim().max(1000), protect: z.boolean().default(true) })
      .and(
        z.discriminatedUnion("source", [
          z.object({
            source: z.literal("credentials"),
            fromProvider: z.boolean().optional(),
            username: z.string().trim().min(1).max(250),
            password: z.string().min(1).max(1000),
            pin: z.string().trim().max(60),
            panelUrl: z
              .string()
              .trim()
              .max(2000)
              .refine((value) => !value || /^https:\/\//i.test(value), "Usa un enlace HTTPS.")
              .optional(),
            panelUsername: z.string().trim().max(250).optional(),
            panelPassword: z.string().max(1000).optional(),
          }),
          z.object({
            source: z.literal("stock"),
            stockId: z.string().uuid(),
            version: z.string().min(5).max(100),
          }),
        ]),
      )
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (!report.supportStockId || report.module !== "reports" || report.status === "resolved")
      throw new Error("Reporte no disponible.");
    if (!report.data.clientName && !report.data.supportClientPhone)
      throw new Error("La cuenta reportada no tiene cliente asignado.");
    const crypto = await import("@/lib/deliveries/deliveries.server");
    const db = ops.opsDB();
    if (report.data.customerRefundCents) throw new Error("Ya se otorgó saldo por esta entrega.");
    if (report.data.replacementDocumentId)
      throw new Error("Ya hay una reposición en este reporte. Puedes copiarla desde Más acciones.");
    const snapshot = await readReplacementOriginal(ops, report.id);
    const { businessToday } = await import("@/lib/stock/duration");
    if (snapshot.expiresOn && snapshot.expiresOn < businessToday())
      throw new Error("La entrega original ya venció.");
    let username = "",
      password = "",
      profile = "",
      pin = "",
      link = "",
      panelUsername = "",
      panelPassword = "";
    if (data.source === "credentials") {
      ({ username, password, pin } = data);
      link = data.panelUrl || "";
      panelUsername = data.panelUsername || "";
      panelPassword = data.panelPassword || "";
    } else {
      const choice = await db
        .from("stock_items")
        .select("*")
        .eq("id", data.stockId)
        .eq("updated_at", data.version)
        .is("business_id", null)
        .eq("status", "available")
        .maybeSingle();
      if (choice.error || !choice.data) throw new Error("La cuenta ya no está disponible.");
      const { rowToStock } = await import("@/lib/stock/stock.server");
      const item = await rowToStock(choice.data);
      ({ username, password, profilePin: pin } = item);
      profile = item.profileName || "";
      if (item.panelUrl || item.panelUsername || item.panelPassword) {
        const { stockPanelFields } = await import("@/lib/stock/delivery-panel");
        const { normalizedClientPhone } = await import("@/lib/customer/remember-client.server");
        const phone = normalizedClientPhone(snapshot.clientWhatsapp || "");
        const contacts = item.stockKind === "complete" && phone &&
          phone === normalizedClientPhone(report.data.supportClientPhone || "")
          ? (await ops.readRecords("clients")).filter(c =>
              (!c.data.shopId || c.data.shopId === "main") && normalizedClientPhone(c.data.whatsapp || "") === phone)
          : [];
        const tier = contacts.length === 1 && contacts[0].status === "active" ? contacts[0].priceTier : undefined;
        ({ link, panelUsername, panelPassword } = stockPanelFields(item, tier));
      }
      if (!username || !password)
        throw new Error("La cuenta no tiene credenciales de entrega completas.");
    }
    const id = globalThis.crypto.randomUUID();
    const date = new Date();
    const now = date.toISOString();
    const expiresAt = new Date(
      Math.min(
        date.getTime() + 3 * 86400000,
        snapshot.expiresOn ? Date.parse(snapshot.expiresOn + "T23:59:59-06:00") : Infinity,
      ),
    ).toISOString();
    const token = crypto.randomToken();
    const accessPassword = crypto.randomToken().slice(0, 12);
    const document: import("@/lib/deliveries/types").ProtectedDeliveryPrivate = {
      id,
      token,
      accessPassword,
      protectedWithPassword: true,
      createdAt: now,
      updatedAt: now,
      expiresAt,
      platform: report.title,
      client: report.data.clientName,
      whatsapp: report.data.supportClientPhone,
      username,
      password,
      link,
      panelUsername,
      panelPassword,
      imageCount: 0,
      images: [],
      attachment: null,
      maxViews: null,
      viewCount: 0,
      lastViewedAt: null,
      status: data.protect ? "active" : "suspended",
      notes: [profile ? "Perfil: " + profile : "", pin ? "PIN del perfil: " + pin : "", data.note].filter(Boolean).join("\n"),
      history: [{ at: now, kind: "created", detail: "Reposición preparada desde Soporte" }],
    };
    const previous: { at: string; text: string; note?: string }[] = JSON.parse(
      report.data.supportEvents || "[]",
    );
    const fromProvider = data.source === "credentials" && data.fromProvider;
    if (fromProvider && !report.data.provider) throw new Error("El reporte no tiene proveedor registrado.");
    const payload = {
      ...report.data,
      ...(fromProvider ? { providerOutcome: actions.provider_replace } : {}),
      replacementDocumentId: id,
      replacementExpiresOn: snapshot.expiresOn || "",
      ...(data.protect ? {} : { replacementDirect: "1" }),
      ...(data.source === "stock" ? { replacementStockId: data.stockId } : {}),
      clientOutcome: "Reposición preparada",
      supportStage: "En proceso",
      supportEvents: JSON.stringify([
        ...previous,
        ...(fromProvider ? [{ at: now, text: actions.provider_replace }] : []),
        { at: now, text: "Reposición preparada" },
      ]),
    };
    const result = await db.rpc(
      data.source === "stock" ? "ma2_support_use_stock" : "ma2_support_add_replacement",
      {
        ...(data.source === "stock"
          ? { p_stock: data.stockId, p_stock_version: data.version }
          : {}),
        p_case: report.id,
        p_version: report.version,
        p_payload: await crypto.encryptPayload(payload),
        p_document_id: id,
        p_document: await crypto.encryptPayload(document),
      },
    );
    if (result.error) throw new Error(result.error.message || "No se pudo guardar la reposición.");
    return replacementAccess(document, !data.protect);
  });

export const supportReplacementLink = createServerFn({ method: "POST" })
  .validator((v: unknown) => caseAuth.parse(v))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (!report.supportStockId || report.module !== "reports" || !report.data.replacementDocumentId)
      throw new Error("No hay una reposición disponible.");
    const delivery = await import("@/lib/deliveries/deliveries.server");
    if (report.data.replacementStockId) {
      const held = await ops.opsDB().from("stock_items").select("id")
        .eq("id", report.data.replacementStockId).is("business_id", null)
        .eq("protected_delivery_id", report.data.replacementDocumentId)
        .in("status", ["assigned", "expiring"]).is("support_case_id", null).maybeSingle();
      if (held.error || !held.data) throw new Error("Este reemplazo ya no está asignado al cliente.");
    }
    const row = await delivery.getDeliveryRow(report.data.replacementDocumentId);
    if (!row || row.status !== "active") throw new Error("La reposición ya no está disponible.");
    const document = await delivery.decryptPayload<import("@/lib/deliveries/types").ProtectedDeliveryPrivate>(String(row.detail));
    const direct = report.data.replacementDirect === "1";
    if (report.data.replacementExpiresOn) {
      const { businessToday } = await import("@/lib/stock/duration");
      if (report.data.replacementExpiresOn < businessToday()) throw new Error("La reposición ya venció.");
    }
    if (!direct && document.expiresAt && Date.parse(document.expiresAt) <= Date.now())
      throw new Error("La reposición ya venció.");
    return replacementAccess(document, direct);
  });

async function replacementAccess(document: import("@/lib/deliveries/types").ProtectedDeliveryPrivate, direct: boolean) {
  if (!direct) {
    const { id, token, accessPassword } = document;
    return { id, token, accessPassword };
  }
  const { stockCredentialsText } = await import("@/lib/stock/delivery-panel");
  const credentials = [
    stockCredentialsText({ ...document, profileName: "", profilePin: "" }),
    document.link && `🔗 Panel: ${document.link}`,
    document.panelUsername && `Usuario del panel: ${document.panelUsername}`,
    document.panelPassword && `Contraseña del panel: ${document.panelPassword}`,
    document.notes,
  ].filter(Boolean).join("\n");
  return { credentials };
}

async function customerWarrantyDaysForStock(ops: Awaited<ReturnType<typeof access>>, stock: import("@/lib/stock/types").StockItem) {
  const { pricingKey } = await import("@/lib/customer/pricing");
  const { data, error } = await ops.opsDB().from("ma2_product_prices").select("warranty_days")
    .eq("product_key", pricingKey(stock.platform, stock.stockKind, stock.durationMonths || 1)).maybeSingle();
  if (error) throw new Error("No se pudo consultar la garantía del servicio.");
  const configured = Number(data?.warranty_days);
  return configured > 0 ? configured : 25;
}

async function warrantyContext(code: string, caseId: string) {
  const ops = await access(code);
  const report = await ops.readRecord(caseId);
  if (report.module !== "reports" || !report.supportStockId) throw new Error("Reporte no disponible.");
  const original = await readReplacementOriginal(ops, caseId);
  const reportedOn = report.data.reportedOn || new Intl.DateTimeFormat("en-CA", {
    timeZone:"America/Monterrey",year:"numeric",month:"2-digit",day:"2-digit",
  }).format(new Date(report.createdAt));
  const paidCents = Math.round((original.salePrice || 0) * 100);
  const defaultDays = Number(report.data.customerWarrantyDaysAtReport) || await customerWarrantyDaysForStock(ops, original);
  return { ops, report, original, reportedOn, paidCents, defaultDays };
}

export const supportCustomerWarranty = createServerFn({method:"POST"})
  .validator((value:unknown)=>caseAuth.parse(value))
  .handler(async ({data}) => {
    const {original,reportedOn,paidCents,defaultDays} = await warrantyContext(data.code,data.caseId);
    return {deliveredOn:original.deliveredOn,reportedOn,paidCents,defaultDays};
  });

export const supportCustomerRefund = createServerFn({method:"POST"})
  .validator((value:unknown)=>caseAuth.extend({
    days:z.number().int().min(1).max(365), cents:z.number().int().min(1).max(100000000),
    exception:z.string().trim().max(500),
  }).parse(value))
  .handler(async ({data}) => {
    const {ops,report,original,reportedOn,paidCents,defaultDays} = await warrantyContext(data.code,data.caseId);
    if (![25,30,defaultDays].includes(data.days) || !original.deliveredOn || paidCents<1 || report.data.replacementDocumentId)
      throw new Error("La entrega no está disponible para saldo por garantía.");
    const {customerWarrantyQuote} = await import("./customer-warranty");
    const quote = customerWarrantyQuote(original.deliveredOn,reportedOn,paidCents,data.days);
    if (!quote.eligible && !data.exception) throw new Error("Autoriza y explica la excepción fuera de garantía.");
    const {normalizedClientPhone}=await import("@/lib/customer/remember-client.server");
    const phone=normalizedClientPhone(original.clientWhatsapp);
    const matches=phone ? (await ops.readRecords("clients")).filter(client =>
      client.status==="active" && (!client.data.shopId || client.data.shopId==="main") &&
      normalizedClientPhone(client.data.whatsapp || "")===phone) : [];
    if (matches.length!==1) throw new Error("Identifica de forma única al cliente en Clientes antes de abonar.");
    const {purchaseRecordId}=await import("@/lib/customer/purchase-identity.server");
    const refundId=purchaseRecordId("stock-customer-warranty",original.id,
      [original.relatedOrderId,original.deliveredOn].join(":"));
    const {encryptPayload}=await import("@/lib/deliveries/deliveries.server");
    const {stockRevocationPayload}=await import("@/lib/stock/stock.server");
    const payload={...report.data, supportStage:"Cerrado",clientOutcome:"Saldo a favor otorgado",
      customerRefundCents:String(data.cents),customerWarrantyDays:String(data.days),customerWarrantyException:data.exception,
    };
    const result=await ops.opsDB().rpc("ma2_support_customer_refund",{
      p_case:report.id,p_version:report.version,p_client:matches[0].id,p_cents:data.cents,p_refund:refundId,
      p_payload:await encryptPayload(payload),
      p_document:await stockRevocationPayload(original.protectedDeliveryId,"Acceso cerrado por compensación"),
    });
    if (result.error) throw new Error(result.error.message);
    return {ok:true as const};
  });

export const supportFamilyHold = createServerFn({method:"POST"})
  .validator((value:unknown)=>caseAuth.extend({hold:z.boolean()}).parse(value))
  .handler(async ({data})=>{
    const ops=await access(data.code);
    const result=await ops.opsDB().rpc("ma2_support_family_hold",{p_case:data.caseId,p_hold:data.hold});
    if (result.error) throw new Error(result.error.message);
    return {ok:true as const};
  });
