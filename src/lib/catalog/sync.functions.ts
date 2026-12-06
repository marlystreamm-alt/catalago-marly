import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AppState } from "./types";
import { publicCatalogState } from "./public-state";
import { normalizeState } from "./storage";

/** Supabase is the shared source of truth for the main MA² catalogs. */
export const catalogSyncLoad = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({ token: z.string().min(20).max(1000).optional() }).parse(value))
  .handler(async ({ data }): Promise<{ state: AppState; updatedAt: string | null }> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.token) {
      await (await import("@/lib/sessions.server")).requireServerSession(data.token);
    }
    const db = supabaseAdmin as any;
    const result = await db.from("catalog_app_state").select("state,updated_at").eq("id", 1).maybeSingle();
    if (result.error) throw new Error("No se pudo cargar el catálogo");
    const state = normalizeState(result.data?.state);
    if (data.token) {
      const settings = await db.from("notification_settings").select("admin_must_change").eq("id", 1).single();
      if (settings.error || settings.data?.admin_must_change) throw new Error("Actualiza tu contraseña para continuar");
      return { state, updatedAt: result.data?.updated_at ?? null };
    }

    const customer = await import("@/lib/customer/customer.server");
    const context = customer.hasCustomerSessionCookie("ma2")
      ? await customer.customerContext("ma2").catch(() => null) : null;
    const tier = context?.account.price_tier === "reseller" && !context.account.must_change ? "reseller" : "retail";
    return { state: publicCatalogState(state, tier), updatedAt: result.data?.updated_at ?? null };
  });

export const catalogSyncSave = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({ code: z.string().min(4), state: z.any() }).parse(value))
  .handler(async ({ data }): Promise<{ ok: true; updatedAt: string }> => {
    const { requireAdminCode } = await import("@/lib/notify/notify.server");
    await requireAdminCode(data.code);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const updatedAt = new Date().toISOString();
    const { error } = await db.from("catalog_app_state").upsert({ id: 1, state: data.state, updated_at: updatedAt }, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return { ok: true, updatedAt };
  });
