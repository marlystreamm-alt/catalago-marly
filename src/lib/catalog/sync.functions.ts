import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AppState } from "./types";
import { publicCatalogState } from "./public-state";
import { normalizeState } from "./storage";

/** Supabase is the shared source of truth for the main MA² catalogs. */
export const catalogSyncLoad = createServerFn({ method: "POST" })
  .validator((value: unknown) => z.object({
    token: z.string().min(20).max(1000).optional(),
    restoreSession: z.boolean().optional(),
  }).parse(value))
  .handler(async ({ data }): Promise<{
    state: AppState;
    updatedAt: string | null;
    admin?: { mustChangePassword: boolean };
  }> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    let admin: { mustChangePassword: boolean } | undefined;
    if (data.token) {
      const { requireServerSession, InvalidAdminSessionError } = await import("@/lib/sessions.server");
      const session = await requireServerSession(data.token).catch(error => {
        if (data.restoreSession && error instanceof InvalidAdminSessionError) return null;
        throw error;
      });
      if (session) {
        const settings = await db.from("notification_settings").select("admin_must_change").eq("id", 1).single();
        if (settings.error || !settings.data) throw new Error("No se pudo validar el acceso al catálogo");
        admin = { mustChangePassword: Boolean(settings.data.admin_must_change) };
        if (!admin.mustChangePassword) {
          const result = await db.from("catalog_app_state").select("state,updated_at").eq("id", 1).maybeSingle();
          if (result.error) throw new Error("No se pudo cargar el catálogo");
          return { state: normalizeState(result.data?.state), updatedAt: result.data?.updated_at ?? null, admin };
        }
        if (!data.restoreSession) throw new Error("Actualiza tu contraseña para continuar");
      }
    }

    const customer = await import("@/lib/customer/customer.server");
    const tier = customer.hasCustomerSessionCookie("ma2")
      ? await customer.customerCatalogTier().catch(() => "retail" as const)
      : "retail";
    const result = await db.rpc("ma2_public_catalog", { p_tier: tier }).maybeSingle();
    if (result.error) throw new Error("No se pudo cargar el catálogo");
    return {
      state: publicCatalogState(normalizeState(result.data?.state), tier),
      updatedAt: result.data?.updated_at ?? null,
      admin,
    };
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
