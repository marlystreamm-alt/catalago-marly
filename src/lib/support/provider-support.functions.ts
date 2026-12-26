import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  buildProviderReport,
  providerCreditCents,
  providerReportTemplate,
  sameProvider,
} from "./provider-report";
import type { OpsRecord } from "@/lib/workspace/model";

const credentials = z.object({ code: z.string().min(4) });
const providerInput = credentials.extend({ providerId: z.string().uuid() });
const caseInput = credentials.extend({ caseId: z.string().uuid() });

async function access(code: string) {
  const { requireAdminCode } = await import("@/lib/notify/notify.server");
  await requireAdminCode(code);
  return import("@/lib/workspace/operations.server");
}

function matchesProvider(report: OpsRecord, provider: OpsRecord) {
  return (
    Boolean(report.supportStockId) &&
    (report.data.providerId
      ? report.data.providerId === provider.id
      : sameProvider(report.data.provider, provider.title))
  );
}

async function reportProvider(ops: Awaited<ReturnType<typeof access>>, report: OpsRecord) {
  const candidates = (await ops.readRecords("providers")).filter((provider) =>
    matchesProvider(report, provider),
  );
  if (candidates.length > 1)
    throw new Error("Hay fichas de proveedor que coinciden. Revisa su identificación.");
  return candidates[0];
}

export const supportProviderDraft = createServerFn({ method: "POST" })
  .validator((v: unknown) => caseInput.extend({ includePassword: z.boolean().optional() }).parse(v))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = await ops.readRecord(data.caseId);
    if (report.module !== "reports" || !report.supportStockId)
      throw new Error("Reporte no disponible.");
    const provider = await reportProvider(ops, report);
    const row = await ops
      .opsDB()
      .from("notification_log")
      .select("detail")
      .eq("channel", "support_snapshot:" + report.id)
      .maybeSingle();
    if (row.error || !row.data) throw new Error("No se pudo consultar el detalle del reporte.");
    const { decryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const original = await decryptPayload<import("@/lib/stock/types").StockItem>(row.data.detail);
    const root = await ops.opsDB().from("stock_items").select("family_hold_case_id")
      .eq("id",original.parentStockId || original.id).is("business_id",null).maybeSingle();
    if (root.error) throw new Error("No se pudo comprobar si existe un reporte general.");
    if (root.data?.family_hold_case_id && root.data.family_hold_case_id!==report.id)
      throw new Error("Usa el reporte general ya abierto para contactar al proveedor. Cada cliente conserva su seguimiento.");
    const { validWhatsApp, phoneNumber } = await import("@/lib/workspace/model");
    const name = provider?.title || report.data.provider || "";
    const template = provider?.data.reportTemplate?.trim() || providerReportTemplate(name);
    const phone = provider?.data.whatsapp || report.data.providerPhone || "";
    const date = (value: string | null) => value?.slice(0, 10).split("-").reverse().join("/") || "";
    const type = original.stockKind === "profile" ? "Perfil" : "Completa";
    const includePassword =
      data.includePassword !== false && provider?.data.reportPassword === "Sí";
    return {
      name,
      phone: validWhatsApp(phone) ? phoneNumber(phone) : "",
      includesPassword: includePassword && template.includes("{{contraseña}}"),
      text: buildProviderReport(
        template,
        {
          plataforma: original.platform,
          tipo: type,
          tipo_corto: type === "Perfil" ? "P" : "C",
          membresía: original.accountType,
          correo: original.username,
          contraseña: original.password,
          falla: report.data.failure,
          compra: date(original.acquiredOn),
          entrega: date(original.deliveredOn),
          fecha_falla: date(report.data.failedOn),
          vigencia: date(original.expiresOn),
          garantía_hasta: date(report.data.warrantyUntil),
        },
        includePassword,
      ),
    };
  });

export const providerSupportHistory = createServerFn({ method: "POST" })
  .validator((v: unknown) => providerInput.parse(v))
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const provider = await ops.readRecord(data.providerId);
    if (provider.module !== "providers") throw new Error("Proveedor no disponible.");
    const providers = await ops.readRecords("providers");
    const uniqueLegacy =
      providers.filter((p) => sameProvider(p.title, provider.title)).length === 1;
    const db = ops.opsDB();
    const { decryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const entries: { id: string; kind: string; cents: number; reference: string; date: string }[] =
      [];
    for (let start = 0; ; start += 250) {
      const result = await db
        .from("notification_log")
        .select("id,kind,created_at,detail")
        .eq("channel", "provider_credit:" + provider.id)
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, start + 249);
      if (result.error) throw new Error("No se pudo consultar el historial de saldo.");
      entries.push(
        ...(await Promise.all(
          (result.data || []).map(
            async (row: { id: string; kind: string; created_at: string; detail: string }) => ({
              id: row.id,
              kind: row.kind,
              date: row.created_at,
              ...(await decryptPayload<{ cents: number; reference: string }>(row.detail)),
            }),
          ),
        )),
      );
      if ((result.data || []).length < 250) break;
    }
    const cases = (await ops.readRecords("reports"))
      .filter((r) => matchesProvider(r, provider) && (r.data.providerId || uniqueLegacy))
      .map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        failure: r.data.failedOn,
        warrantyUntil: r.data.warrantyUntil || "",
        outcome: r.data.providerOutcome || "",
      }));
    return { entries, cases };
  });

export const providerPostCredit = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    credentials
      .extend({
        providerId: z.string().uuid().optional(),
        caseId: z.string().uuid().optional(),
        requestId: z.string().uuid(),
        kind: z.enum(["credit", "consumption"]),
        cents: z.number().int().positive().max(100_000_000),
        reference: z.string().trim().min(3).max(250),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const ops = await access(data.code);
    const report = data.caseId ? await ops.readRecord(data.caseId) : null;
    if (report && (report.module !== "reports" || !report.supportStockId || data.kind !== "credit"))
      throw new Error("Reporte no disponible para acreditar.");
    const provider = report
      ? await reportProvider(ops, report)
      : data.providerId
        ? await ops.readRecord(data.providerId)
        : null;
    if (provider?.module !== "providers")
      throw new Error("Vincula una ficha de proveedor antes de registrar el movimiento.");
    const db = ops.opsDB();
    const id = report?.id || data.requestId;
    const previous = await db
      .from("notification_log")
      .select("id")
      .eq("id", id)
      .eq("channel", "provider_credit:" + provider.id)
      .eq("kind", data.kind)
      .maybeSingle();
    if (previous.error)
      throw new Error("No se pudo comprobar si el movimiento ya estaba registrado.");
    if (previous.data) return { ok: true as const };
    const balance =
      providerCreditCents(provider.data.credit) +
      (data.kind === "credit" ? data.cents : -data.cents);
    if (balance < 0) throw new Error("El consumo supera el saldo a favor.");
    const { encryptPayload } = await import("@/lib/deliveries/deliveries.server");
    const events = report ? JSON.parse(report.data.supportEvents || "[]") : [];
    const reportPayload = report
      ? await encryptPayload({
          ...report.data,
          providerId: provider.id,
          providerOutcome: "Saldo a favor confirmado",
          providerCreditPosted: "yes",
          supportEvents: JSON.stringify([
            ...events,
            {
              at: new Date().toISOString(),
              text: "Saldo a favor confirmado",
              note: data.reference,
            },
          ]),
        })
      : null;
    const result = await db.rpc("ma2_provider_credit_post", {
      p_provider: provider.id,
      p_provider_version: provider.version,
      p_provider_payload: await encryptPayload({
        ...provider.data,
        credit: (balance / 100).toFixed(2),
      }),
      p_entry: id,
      p_kind: data.kind,
      p_entry_payload: await encryptPayload({ cents: data.cents, reference: data.reference }),
      p_case: report?.id ?? null,
      p_case_version: report?.version ?? null,
      p_case_payload: reportPayload,
    });
    if (result.error)
      throw new Error(result.error.message || "No se pudo registrar el movimiento.");
    return { ok: true as const };
  });
