import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const auth = z.object({ credential: z.string().min(4).max(500), portal: z.enum(["main","shop"]) });
const preferences = z.object({
  enabled: z.boolean(),
  runAt: z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/, "Elige un horario en intervalos de 15 minutos."),
});
type Report = {
  account_id: string;
  account_name: string;
  period: "daily" | "weekly" | "monthly";
  starts_on: string;
  ends_on: string;
  income_cents: number;
  expense_cents: number;
  expected_cents: number;
  counted_cents: number | null;
  unresolved_notices: number;
  definitive: boolean;
};

async function authorized(input: z.infer<typeof auth>) {
  let scope = "main";
  if (input.portal === "shop") {
    const { requireOwnerCtx } = await import("@/lib/menus/menus.server");
    const { business, kind } = await requireOwnerCtx(input.credential);
    if (kind !== "dueno" || business.accessTemp || business.slug === "ma2" || !business.features.finance) {
      throw new Error("Solo el propietario con acceso vigente puede configurar Finanzas.");
    }
    scope = business.id;
  } else {
    await (await import("@/lib/notify/notify.server")).requireAdminCode(input.credential);
  }
  const { opsDB } = await import("./operations.server");
  return { db: opsDB(), scope };
}

export const financeAutomationLoad = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.parse(input))
  .handler(async ({ data }) => {
    const { db, scope } = await authorized(data);
    const { data: settings, error } = await db.from("martgor_finance_automation_settings")
      .select("enabled,run_at").eq("scope_key", scope).maybeSingle();
    if (error) throw new Error("No se pudo consultar el horario de los cortes.");
    const reports: Report[] = [];
    for (let from = 0; ; from += 500) {
      const result = await db.from("martgor_finance_period_reports")
        .select("account_id,account_name,period,starts_on,ends_on,income_cents,expense_cents,expected_cents,counted_cents,unresolved_notices,definitive")
        .eq("scope_key", scope).order("ends_on", { ascending: false }).order("period").order("account_id")
        .range(from, from + 499);
      if (result.error) throw new Error("No se pudo consultar el historial de cortes.");
      reports.push(...result.data);
      if (result.data.length < 500) break;
    }
    return { settings: { enabled: settings?.enabled ?? true, runAt: settings?.run_at.slice(0,5) ?? "00:30" }, reports };
  });

export const financeAutomationSave = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.extend({ settings: preferences }).parse(input))
  .handler(async ({ data }) => {
    const { db, scope } = await authorized(data);
    const result = await db.from("martgor_finance_automation_settings").upsert({
      scope_key: scope, enabled: data.settings.enabled, run_at: data.settings.runAt,
    }, { onConflict: "scope_key" });
    if (result.error) throw new Error("No se pudo guardar el horario de los cortes.");
    return { ok: true as const };
  });
