import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CUSTOMER_RECORD_MODULES, MODULES, DEFINITIONS, validatePayload, phoneNumber, validFullName, type Payload } from "./model";
const auth = z.object({ code: z.string().min(4).max(200) });
const id = z.string().uuid();
const payload = z.record(z.string().max(7_100_000));
async function gate(code: string) {
  await (await import("@/lib/notify/notify.server")).requireAdminCode(code);
  return import("./operations.server");
}
export const opsLoad = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.parse(v))
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    const [records, entries] = await Promise.all([s.readRecords(), s.walletEntries()]);
    const mainRecords = records.filter((r) => !r.data.shopId || r.data.shopId === "main");
    const mainIds = new Set(mainRecords.map((r) => r.id));
    return {
      records: mainRecords
        .map((r) => {
          const { portalHash, attachment, ...data } = r.data;
          return { ...r, data };
        }),
      entries: entries.filter((e) => mainIds.has(e.client_id)),
    };
  });
export const opsStockOptions = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.extend({ includeClients: z.boolean() }).parse(v))
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    // Options use only providers and, during delivery, active main-shop clients.
    const [providers, clients] = await Promise.all([
      s.readRecords("providers"),
      data.includeClients ? s.readRecords("clients", { status: "active" }) : [],
    ]);
    return {
      providers: providers.filter(r => !r.data.shopId || r.data.shopId === "main").map(r => ({
        title: r.title, status: r.status, credit: Number(r.data.credit || 0),
      })),
      clients: clients.filter(r => !r.data.shopId || r.data.shopId === "main").map(r => ({
        id: r.id, name: r.title, whatsapp: r.data.whatsapp || "", email: r.data.email || "",
        clientReference: r.clientReference, priceTier: r.priceTier,
      })),
    };
  });
export const opsGet = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.extend({ id }).parse(v))
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    const r = await s.readRecord(data.id);
    const { portalHash, ...safe } = r.data;
    return { ...r, data: safe };
  });
export const opsQuickClient = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.extend({
    name: z.string().trim().min(2).max(160), whatsapp: z.string().trim().min(1).max(25),
  }).parse(value))
  .handler(async ({ data }) => {
    const operations = await gate(data.code);
    const { normalizedClientPhone, rememberOrderClient } = await import("@/lib/customer/remember-client.server");
    const phone = normalizedClientPhone(data.whatsapp);
    if (!phone) throw new Error("Escribe un WhatsApp válido con lada.");
    if (!validFullName(data.name)) throw new Error("Escribe nombre completo y apellido.");
    const match = (await operations.readRecords("clients")).filter(record =>
      (!record.data.shopId || record.data.shopId === "main") && normalizedClientPhone(record.data.whatsapp || "") === phone);
    if (match.length > 1 || match[0]?.status === "inactive") {
      throw new Error("Este WhatsApp ya está registrado. Revisa la ficha en Clientes.");
    }
    if (match[0]) return match[0];
    const id = await rememberOrderClient(data.name, phone);
    if (!id) throw new Error("No se pudo guardar el cliente.");
    const record = await operations.readRecord(id);
    if (record.status !== "active") throw new Error("El cliente no está activo.");
    return record;
  });

export const opsSave = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth
      .extend({
        id: id.optional(),
        version: z.number().int().positive().optional(),
        module: z.enum(MODULES),
        title: z.string().trim().min(1).max(160),
        status: z.string().max(40),
        payload,
        manualContact: z.object({
          name: z.string().trim().max(160),
          email: z.union([z.literal(""), z.string().trim().email().max(254)]),
          whatsapp: z.string().trim().min(1).max(25),
        }).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    if (!DEFINITIONS[data.module].statuses.includes(data.status))
      throw new Error("Estado inválido");
    validatePayload(data.module, data.payload);
    if (
      data.module === "codes" &&
      data.status === "active" &&
      Date.parse(data.payload.expiresAt) <= Date.now()
    )
      throw new Error("El código activo debe tener una vigencia futura");
    if (data.module === "clients" && !data.id) {
      if(!validFullName(data.title))throw new Error("Escribe nombre completo y apellido");
      const normalizeName=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLowerCase();
      const clients = await s.readRecords("clients");
      if (clients.some(r => (!r.data.shopId || r.data.shopId === "main") && (
        phoneNumber(r.data.whatsapp || "") === phoneNumber(data.payload.whatsapp) ||
        normalizeName(r.title) === normalizeName(data.title)
      ))) throw new Error("Ya existe una ficha para este cliente. Busca y vincula el registro existente.");
    }
    if (
      Object.entries(data.payload).some(
        ([key, value]) => value.length > (key === "attachment" ? 4_100_000 : 10000),
      )
    )
      throw new Error("El archivo o texto supera el tamaño permitido");
    const fields = new Set([
      ...DEFINITIONS[data.module].fields.map((f) => f.key),
      "attachment",
      "filename",
      "filetype",
      ...(data.module === "requests" ? ["privateRequestDetails", "requestFlow"] : []),
    ]);
    const clean: Payload = {};
    for (const [key, v] of Object.entries(data.payload)) if (fields.has(key)) clean[key] = v;
    if (data.module === "providers" && clean.warrantyDays && !/^\d{1,4}$/.test(clean.warrantyDays))
      throw new Error("Indica la garantía en días enteros.");
    if (clean.requestFlow && !["request","manual"].includes(clean.requestFlow))
      throw new Error("Tipo de pedido inválido.");
    if (data.module === "clients" && !data.id) {
      const phone = phoneNumber(clean.whatsapp || "");
      if (!/^\d{11,15}$/.test(phone)) throw new Error("Escribe un WhatsApp válido; se agrega la lada +52 a los números de 10 dígitos");
      clean.whatsapp = phone;
    }
    if (
      clean.attachment &&
      !/^data:(application\/pdf|image\/(jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/.test(
        clean.attachment,
      )
    )
      throw new Error("Adjunta PDF o imagen JPG, PNG o WebP");
    if (data.module === "referrals") {
      const all = await s.readRecords("referrals");
      if (
        all.some((r) => r.id !== data.id && r.data.code.toLowerCase() === clean.code.toLowerCase())
      )
        throw new Error("Ese código ya existe");
    }
    if (data.manualContact) {
      if (data.module !== "requests" || clean.clientId) throw new Error("Revisa el cliente del pedido");
      const { rememberOrderClient, normalizedClientPhone } = await import("@/lib/customer/remember-client.server");
      const { name, whatsapp, email } = data.manualContact;
      const phone = normalizedClientPhone(whatsapp);
      if (!phone) throw new Error("Escribe un número de WhatsApp válido con lada");
      const clientId = await rememberOrderClient(name || phone, phone, email);
      if (!clientId) throw new Error("No se pudo vincular al cliente");
      clean.clientId = clientId;
    }
    if (clean.clientId) {
      const client = await s.readRecord(clean.clientId);
      if (client.module !== "clients") throw new Error("Cliente inválido");
    }
    if (data.id) {
      const old = await s.readRecord(data.id);
      if (old.supportStockId) throw new Error("Los reportes de inventario se editan desde Soporte.");
      if (old.module !== data.module || old.version !== data.version)
        throw new Error("El registro cambió. Actualiza antes de guardar.");
      if (old.module === "clients") {
        if(!validFullName(data.title))throw new Error("Escribe nombre completo y apellido");
        const normalizeName=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLowerCase();
        const clients = await s.readRecords("clients");
        if (clients.some(r => r.id !== data.id && (!r.data.shopId || r.data.shopId === "main") && (
          phoneNumber(r.data.whatsapp || "") === phoneNumber(data.payload.whatsapp) ||
          normalizeName(r.title) === normalizeName(data.title)
        ))) throw new Error("Ya existe una ficha para este cliente. Busca y vincula el registro existente.");
        const phone = phoneNumber(clean.whatsapp || "");
        if (!/^\d{11,15}$/.test(phone)) throw new Error("Escribe un WhatsApp válido; se agrega la lada +52 a los números de 10 dígitos");
        clean.whatsapp = phone;
      }
      if (old.module === "requests" && old.data.requestFlow) clean.requestFlow = old.data.requestFlow;
      if (old.module === "requests" && old.data.orderDocumentId) {
        clean.orderDocumentId = old.data.orderDocumentId;
        clean.deliveryUrl = old.data.deliveryUrl;
      }
      if (old.module === "providers") {
        if (old.data.credit !== undefined) clean.credit = old.data.credit;
      }
      if (old.data.portalHash) clean.portalHash = old.data.portalHash;
      if(old.module==="clients" && old.data.shopId)clean.shopId=old.data.shopId;
      if (old.module === "reports") {
        if (old.data.shopId) clean.shopId = old.data.shopId;
        if (old.data.orderId) {
          clean.orderId = old.data.orderId;
          clean.purchaseTitle = old.data.purchaseTitle || old.data.platform || "";
          clean.clientId = old.data.clientId;
        }
      }
      if(old.module==="config"&&old.data.storeAppearance)clean.storeAppearance=old.data.storeAppearance;
      if(old.module==="requests"&&(old.data.comboStockIds||old.data.manualStockId))throw new Error("La entrega registrada se consulta en Entregas");
      const saved=await s.changeRecord(old, { title: data.title, status: data.status, data: clean });
      if(old.module==="requests"&&["completed","cancelled"].includes(saved.status)){
        await s.opsDB().from("orders").update({status:"atendido",attended_at:new Date().toISOString()}).eq("id",saved.id).eq("catalog_id","customer-request");
      }
      if(old.module==="reports"&&saved.status==="resolved"){
        await s.opsDB().from("orders").update({status:"atendido",attended_at:new Date().toISOString()}).eq("id",saved.id).eq("catalog_id","customer-report");
      }
      return saved;
    }
    return s.createRecord(data.module, data.title, data.status, clean);
  });
export const opsArchive = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.extend({ id, version: z.number().int() }).parse(v))
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    const r = await s.readRecord(data.id);
    if (r.supportStockId) throw new Error("El historial de Soporte se conserva.");
    if (r.version !== data.version) throw new Error("Actualiza el registro antes de retirarlo");
    if(r.module==="requests"&&(r.data.comboStockIds||r.data.manualStockId))throw new Error("La entrega y sus movimientos deben conservarse en el historial");
    if (r.module === "clients") {
      const totals = s.totals(await s.walletEntries(r.id));
      if (Math.round(totals.balance * 100) !== 0 || Math.round(totals.debt * 100) !== 0)
        throw new Error("Primero salda el saldo y el crédito del cliente antes de retirarlo");
    }
    await s.changeRecord(r, { archived_at: new Date().toISOString() });
    return { ok: true };
  });
export const walletPost = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    auth
      .extend({
        clientId: id,
        amount: z.number().finite().positive().max(1_000_000),
        kind: z.enum(["recharge", "withdrawal", "credit", "repayment"]),
        note: z.string().trim().min(1).max(500),
        requestId: id,
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    const amount =
      Math.round(data.amount * 100) *
      (data.kind === "withdrawal" || data.kind === "repayment" ? -1 : 1);
    const result = await s.opsDB().rpc("ma2_wallet_post", {
      p_client: data.clientId,
      p_amount: amount,
      p_kind: data.kind,
      p_note: data.note,
      p_request: data.requestId,
    });
    if (result.error)
      throw new Error(
        /insuficiente|supera|disponible/.test(result.error.message)
          ? result.error.message
          : "No se pudo registrar el movimiento",
      );
    return { ok: true };
  });
export const opsPortalLink = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.extend({ id }).parse(v))
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    const r = await s.readRecord(data.id);
    if (r.module !== "clients" || r.status !== "active")
      throw new Error("Selecciona un cliente activo");
    const token = crypto.randomUUID() + crypto.randomUUID();
    await s.changeRecord(r, { data: { ...r.data, portalHash: await s.hashToken(token) } });
    return { id: r.id, token };
  });
const portal = z.object({ id, token: z.string().min(60).max(100) });
export const portalLoad = createServerFn({ method: "POST" })
  .validator((v: unknown) => portal.parse(v))
  .handler(async ({ data }) => {
    const s = await import("./operations.server");
    const client = await s.portalClient(data.id, data.token);
    const [records, entries] = await Promise.all([
      s.readRecords([...CUSTOMER_RECORD_MODULES, "notices", "faq", "config"]),
      s.walletEntries(client.id),
    ]);
    const now = Date.now();
    const own = records.filter(
      (r) =>
        r.data.clientId === client.id &&
        ["reports", "questions", "requests", "codes", "documents"].includes(r.module) &&
        !(
          r.module === "documents" &&
          (r.status !== "active" || (r.data.expiresAt && Date.parse(r.data.expiresAt) <= now))
        ),
    );
    const shared = records.filter(
      (r) =>
        ["notices", "faq", "config"].includes(r.module) &&
        r.status === "active" &&
        (!r.data.expiresAt || Date.parse(r.data.expiresAt) > now),
    );
    return {
      name: client.title,
      ...s.totals(entries),
      entries: entries.slice(0, 50),
      records: [...own, ...shared].map((r) => {
        const { attachment, privateRequestDetails, ...metadata } = r.data;
        if (r.module === "requests") {
          delete metadata.filename;
          delete metadata.filetype;
        }
        return r.module === "codes" &&
          (r.status !== "active" || Date.parse(r.data.expiresAt) <= now)
          ? { ...r, data: { ...metadata, value: "" }, status: "expired" }
          : { ...r, data: metadata };
      }),
    };
  });
export const portalSubmit = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    portal
      .extend({
        module: z.enum(["reports", "questions", "requests"]),
        title: z.string().trim().min(1).max(160),
        message: z.string().trim().min(1).max(2000),
        platform: z.string().max(100).default(""),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const s = await import("./operations.server");
    const client = await s.portalClient(data.id, data.token);
    const records = await s.readRecords(data.module, { status: "pending" });
    if (records.filter((r) => r.data.clientId === client.id && r.status === "pending").length >= 20)
      throw new Error("Tienes 20 solicitudes pendientes. Espera atención antes de enviar más.");
    await s.createRecord(data.module, data.title, "pending", {
      clientId: client.id,
      message: data.message,
      platform: data.platform,
    });
    return { ok: true };
  });
export const storeNotices = createServerFn({ method: "GET" }).handler(async () => {
  const s = await import("./operations.server");
  const records = await s.readRecords("notices", { status: "active" });
  return records
    .filter(
      (r) =>
        r.status === "active" &&
        r.data.public === "Sí" &&
        (!r.data.expiresAt || Date.parse(r.data.expiresAt) > Date.now()),
    )
    .sort((a, b) => Number(b.data.pinned === "Sí") - Number(a.data.pinned === "Sí"))
    .slice(0, 10)
    .map((r) => ({
      id: r.id,
      title: r.title,
      message: r.data.message || "",
      kind: r.data.kind || "Información",
    }));
});
export const opsImportClients = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.parse(v))
  .handler(async ({ data }) => {
    const s = await gate(data.code);
    const { normalizedClientPhone, rememberOrderClient } = await import("@/lib/customer/remember-client.server");
    const [stock, orders, clientRecords] = await Promise.all([
      (await import("@/lib/stock/stock.server")).listStock(null),
      (await import("@/lib/cyberdocs/cyberdocs.server")).listCyberDocsOrders(),
      s.readRecords("clients"),
    ]);
    for (const record of clientRecords) {
      const phone = normalizedClientPhone(record.data.whatsapp || "");
      if (phone && phone !== record.data.whatsapp) {
        await s.changeRecord(record, { title: record.title, status: record.status, data: { ...record.data, whatsapp: phone } });
      }
    }
    const cyberdocs = await import("@/lib/cyberdocs/cyberdocs.server");
    const normalizedOrders = [];
    for (const order of orders) {
      const phone = normalizedClientPhone(order.whatsapp || "");
      if (order.status === "completed" && phone && phone !== order.whatsapp) {
        normalizedOrders.push(await cyberdocs.updateOrderWhatsApp(order.id, phone));
      } else normalizedOrders.push(order);
    }
    const normalizeName = (value: string) => value.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").trim().replace(/\\s+/g, " ").toLowerCase();
    const isPlaceholder = (value: string, phone: string) => !value || /^(cliente|cliente cyberdoc|cyberdoc)$/.test(value) || value === phone;
    const existingPhones = new Set(clientRecords.map(r => normalizedClientPhone(r.data.whatsapp || "")).filter(Boolean));
    const existingNames = new Set(clientRecords.map(r => normalizeName(r.title)).filter(name => !isPlaceholder(name, "")));
    const contacts = [
      ...normalizedOrders.filter(order => order.status === "completed" && order.whatsapp).map(order => ({
        name: order.clientName || order.whatsapp, whatsapp: order.whatsapp, source: "Cyberdoc" as const,
      })),
      ...stock.filter(item => item.deliveredOn && item.clientWhatsapp && item.clientName.trim()).map(item => ({
        name: item.clientName, whatsapp: item.clientWhatsapp, source: undefined,
      })),
    ];
    let count = 0;
    for (const contact of contacts) {
      const phone = normalizedClientPhone(contact.whatsapp), name = normalizeName(contact.name);
      const placeholder = isPlaceholder(name, phone);
      if (!phone || !name || existingPhones.has(phone) || (!placeholder && existingNames.has(name))) continue;
      await rememberOrderClient(contact.name, phone, undefined, contact.source);
      existingPhones.add(phone);
      if (!placeholder) existingNames.add(name);
      count++;
    }
    return { count };
  });

export const portalDocument = createServerFn({ method: "POST" })
  .validator((v: unknown) => portal.extend({ documentId: id }).parse(v))
  .handler(async ({ data }) => {
    const s = await import("./operations.server");
    const client = await s.portalClient(data.id, data.token);
    const doc = await s.readRecord(data.documentId);
    if (
      doc.module !== "documents" ||
      doc.status !== "active" ||
      doc.data.clientId !== client.id ||
      (doc.data.expiresAt && Date.parse(doc.data.expiresAt) <= Date.now()) ||
      !doc.data.attachment
    )
      throw new Error("Documento no disponible");
    return { attachment: doc.data.attachment, filename: doc.data.filename || "documento" };
  });
