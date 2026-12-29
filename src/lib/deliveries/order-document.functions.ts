import { getPublicConnection } from "@/integrations/supabase/environment";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ProtectedDeliveryPrivate } from "./types";

const target = z.object({ code: z.string().min(4), id: z.string().uuid() });

async function loadTarget(code: string, id: string) {
  const delivery = await import("./deliveries.server");
  await delivery.requireAdminCode(code);
  const row = await delivery.getDeliveryRow(id);
  const saved = row ? await delivery.decryptPayload<ProtectedDeliveryPrivate>(String(row.detail)) : null;
  if (saved && !saved.pendingSetup && saved.status !== "active") {
    throw new Error("Este documento está suspendido o revocado");
  }
  const ops = await import("@/lib/workspace/operations.server");
  let request = null;
  if (!saved || saved.pendingSetup) {
    const found = await ops.opsDB().from("ma2_ops_records").select("*").eq("id", id).eq("module", "requests").maybeSingle();
    if (found.error || (!saved && !found.data)) throw new Error("No se encontró el pedido");
    if (found.data) {
      if (found.data.archived_at) throw new Error("El pedido está archivado");
      request = await ops.decode(found.data);
    }
    if (request && (request.module !== "requests" || request.status === "cancelled" ||
        (request.data.shopId && request.data.shopId !== "main") || (!saved && request.data.deliveryUrl))) {
      throw new Error("Este pedido no admite un documento nuevo");
    }
  }
  return { delivery, ops, row, saved, request };
}

export const orderDocumentInfo = createServerFn({ method: "POST" })
  .validator((v: unknown) => target.parse(v))
  .handler(async ({ data }) => {
    const { saved, request } = await loadTarget(data.code, data.id);
    return {
      platform: saved?.platform || request?.data.platform || request?.title || "",
      token: saved && !saved.pendingSetup ? saved.token : "",
    };
  });

export const createOrderDocument = createServerFn({ method: "POST" })
  .validator((v: unknown) => target.extend({
    password: z.union([z.literal(""), z.string().min(4).max(200)]),
    days: z.number().int().min(1).max(3650),
    maxViews: z.number().int().min(0).max(1000),
    notes: z.string().max(2000),
    images: z.array(z.string().max(1800000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)).max(2),
    attachment: z.object({ name: z.string().min(1).max(240), type: z.string().max(160), dataUrl: z.string().max(8000000) }).nullable(),
  }).parse(v))
  .handler(async ({ data }) => {
    const { delivery, ops, row, saved, request } = await loadTarget(data.code, data.id);
    if (saved && !saved.pendingSetup) return { token: saved.token };
    const now = new Date().toISOString();
    const client = request?.data.clientId ? await ops.readRecord(request.data.clientId) : null;
    const document: ProtectedDeliveryPrivate = {
      id: data.id, createdAt: now, platform: request?.data.platform || request?.title || "",
      client: client?.title || "", whatsapp: client?.data.whatsapp || "",
      username: "", password: "", link: "", viewCount: 0, lastViewedAt: null,
      token: delivery.randomToken(), ...saved,
      updatedAt: now, status: "active", pendingSetup: false,
      notes: [saved?.notes, data.notes].filter(Boolean).join("\n"),
      accessPassword: data.password, protectedWithPassword: Boolean(data.password),
      images: data.images, imageCount: data.images.length, attachment: data.attachment,
      expiresAt: new Date(Date.now() + data.days * 86400000).toISOString(),
      maxViews: data.maxViews || null,
      history: [...(saved?.history || []), { at: now, kind: "created", detail: "Documento creado desde el pedido" }],
    };
    const detail = await delivery.encryptPayload(document);
    const requestPayload = request ? await delivery.encryptPayload({
      ...request.data, deliveryUrl: `${getPublicConnection().appOrigin}/e/${data.id}?t=${encodeURIComponent(document.token)}`,
      orderDocumentId: data.id,
    }) : null;
    const result = await ops.opsDB().rpc("ma2_publish_order_document", {
      p_id: data.id, p_previous: row?.detail ?? null, p_document: detail,
      p_version: request?.version ?? null, p_request_payload: requestPayload,
    });
    if (result.error) throw new Error("No se pudo guardar el documento. Vuelve a abrirlo desde el pedido.");
    return { token: document.token };
  });
