/** Funciones de servidor del panel de avisos (protegidas con el código del administrador). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  DEFAULT_SETTINGS,
  type CloudOrder,
  type NotifyDevice,
  type NotifyLogEntry,
  type NotifySettings,
} from "./types";

const codeSchema = z.object({ code: z.string().min(4) });

const alexaEventSchema = z.object({
  order_new: z.boolean(),
  order_reminder: z.boolean(),
  directory_request: z.boolean(),
  menu_extra_request: z.boolean(),
  payment_proof: z.boolean(),
  client_suspended: z.boolean(),
  stock_review: z.boolean().optional(),
  morning_stock: z.boolean().optional(),
  backup_failure: z.boolean().optional(),
  renewal_due: z.boolean().optional(),
});

const settingsSchema = codeSchema.extend({
  settings: z.object({
    enabled: z.boolean(),
    channelPush: z.boolean(),
    channelEmail: z.boolean(),
    channelWhatsapp: z.boolean(),
    channelAlexa: z.boolean(),
    channelAlexaApp: z.boolean(),
    email: z.string(),
    whatsappNumber: z.string(),
    whatsappProvider: z.enum(["twilio", "whapi", "greenapi"]),
    alexaProvider: z.enum(["voicemonkey", "virtualbuttons", "webhook", "custom"]),
    alexaToken: z.string(),
    alexaDevice: z.string(),
    alexaAppDevice: z.string(),
    alexaWebhookUrl: z.string(),
    alexaWebhookSecret: z.string(),
    alexaMethod: z.enum(["POST", "GET"]),
    alexaBodyTemplate: z.string(),
    alexaEvents: alexaEventSchema,
    alexaEventsApp: alexaEventSchema.optional(),
    alexaOrderNewMessage: z.string().max(500),
    alexaOrderReminderMessage: z.string().max(500),
    repeatEnabled: z.boolean(),
    repeatMinutes: z.number().int().min(5).max(240),
    quietStart: z.string(),
    quietEnd: z.string(),
    autoOffMidnight: z.boolean(),
    timezone: z.string(),
    escalateEnabled: z.boolean(),
    escalateMinutes: z.number().int().min(5).max(720),
    escalateChannel: z.enum(["push", "email", "whatsapp", "alexa"]),
  }),
});

/** ¿Ya hay un código de administrador creado? (público, no revela nada sensible) */
export const notifyStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { loadSettings, ensureVapidConfig } = await import("./notify.server");
  const settings = await loadSettings();
  const vapid = await ensureVapidConfig();
  return {
    hasCode: settings.hasCode,
    vapidPublicKey: vapid.publicKey,
  };
});

/** Inicia sesión en el panel de avisos y devuelve la configuración actual. */
export const notifyLogin = createServerFn({ method: "POST" })
  .validator((d: unknown) => codeSchema.parse(d))
  .handler(async ({ data }): Promise<NotifySettings> => {
    const { requireAdminCode, loadSettings } = await import("./notify.server");
    await requireAdminCode(data.code);
    return { ...(await loadSettings()), hasCode: true };
  });

/** Guarda la configuración de avisos. */
export const notifySaveSettings = createServerFn({ method: "POST" })
  .validator((d: unknown) => settingsSchema.parse(d))
  .handler(async ({ data }): Promise<NotifySettings> => {
    const { requireAdminCode, admin, loadSettings } = await import("./notify.server");
    await requireAdminCode(data.code);
    const s = data.settings;
    const db = await admin();
    const app = s.alexaEventsApp ?? (await loadSettings()).alexaEventsApp;
    const { error } = await db
      .from("notification_settings")
      .update({
        enabled: s.enabled,
        channel_push: s.channelPush,
        channel_email: s.channelEmail,
        channel_whatsapp: s.channelWhatsapp,
        channel_alexa: s.channelAlexa,
        channel_alexa_app: s.channelAlexaApp,
        email: s.email,
        whatsapp_number: s.whatsappNumber,
        whatsapp_provider: s.whatsappProvider,
        alexa_app_device: s.alexaAppDevice,
        alexa_events: { ...s.alexaEvents, ...(app ? { app } : {}) },
        alexa_order_new_message: s.alexaOrderNewMessage,
        alexa_order_reminder_message: s.alexaOrderReminderMessage,
        repeat_enabled: s.repeatEnabled,
        repeat_minutes: s.repeatMinutes,
        quiet_start: s.quietStart,
        quiet_end: s.quietEnd,
        auto_off_midnight: s.autoOffMidnight,
        timezone: s.timezone,
        escalate_enabled: s.escalateEnabled,
        escalate_minutes: s.escalateMinutes,
        escalate_channel: s.escalateChannel,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    if (error) throw new Error(error.message);
    return { ...(await loadSettings()), hasCode: true };
  });

/** Cambia el código de acceso del panel de avisos. */
export const notifyChangeCode = createServerFn({ method: "POST" })
  .validator((d: unknown) => codeSchema.extend({ newCode: z.string().min(6).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const { requireAdminPassword, admin, hashCode, randomSalt } = await import("./notify.server");
    await requireAdminPassword(data.code);
    const salt = randomSalt();
    const db = await admin();
    const { error } = await db
      .from("notification_settings")
      .update({ admin_code_hash: await hashCode(data.newCode.trim(), salt), admin_code_salt: salt })
      .eq("id", 1);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Lista los pedidos recibidos. */
export const notifyListOrders = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    codeSchema.extend({ onlyNew: z.boolean().default(false) }).parse(d),
  )
  .handler(async ({ data }): Promise<CloudOrder[]> => {
    const { requireAdminCode, admin, rowToOrder } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    let query = db.from("orders").select("*").order("created_at", { ascending: false }).limit(100);
    if (data.onlyNew) query = query.eq("status", "nuevo");
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => rowToOrder(r as Record<string, unknown>));
  });

/** Marca un pedido como atendido (o lo regresa a pendiente). */
export const notifySetOrderStatus = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    codeSchema.extend({ id: z.string().uuid(), status: z.enum(["nuevo", "atendido"]) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { requireAdminCode, admin } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    const { error } = await db
      .from("orders")
      .update({
        status: data.status,
        attended_at: data.status === "atendido" ? new Date().toISOString() : null,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Registra el dispositivo actual para recibir notificaciones push. */
export const notifySavePush = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    codeSchema.extend({
      endpoint: z.string().url(),
      p256dh: z.string().min(1),
      auth: z.string().min(1),
      label: z.string().default(""),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { requireAdminCode, admin } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    const { error } = await db
      .from("push_subscriptions")
      .upsert(
        {
          endpoint: data.endpoint,
          p256dh: data.p256dh,
          auth: data.auth,
          label: data.label,
          active: true,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "endpoint" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Lista los dispositivos registrados para avisos push. */
export const notifyListDevices = createServerFn({ method: "POST" })
  .validator((d: unknown) => codeSchema.parse(d))
  .handler(async ({ data }): Promise<NotifyDevice[]> => {
    const { requireAdminCode, admin } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    const { data: rows, error } = await db
      .from("push_subscriptions")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row["id"]),
        label: String(row["label"] ?? ""),
        endpoint: String(row["endpoint"] ?? ""),
        active: row["active"] !== false,
        createdAt: String(row["created_at"] ?? ""),
      };
    });
  });

/** Activa o desactiva un dispositivo. */
export const notifySetDeviceActive = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    codeSchema.extend({ id: z.string().uuid(), active: z.boolean() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { requireAdminCode, admin } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    const { error } = await db
      .from("push_subscriptions")
      .update({ active: data.active })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Elimina un dispositivo registrado. */
export const notifyDeleteDevice = createServerFn({ method: "POST" })
  .validator((d: unknown) => codeSchema.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { requireAdminCode, admin } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    const { error } = await db.from("push_subscriptions").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Historial de avisos enviados. */
export const notifyListLog = createServerFn({ method: "POST" })
  .validator((d: unknown) => codeSchema.parse(d))
  .handler(async ({ data }): Promise<NotifyLogEntry[]> => {
    const { requireAdminCode, admin } = await import("./notify.server");
    await requireAdminCode(data.code);
    const db = await admin();
    const { data: rows, error } = await db
      .from("notification_log")
      .select("*")
      .neq("channel", "protected_delivery")
      .neq("channel", "ma2_config")
      .neq("channel", "ma2_sale")
      .neq("channel", "ma2_demo")
      .not("channel", "like", "martgor_notice_templates:%")
      .not("channel", "like", "support_snapshot:%")
      .not("channel", "like", "support_evidence:%")
      .not("channel", "like", "provider_credit:%")
      .order("created_at", { ascending: false })
      .limit(150);
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row["id"]),
        createdAt: String(row["created_at"] ?? ""),
        orderId: (row["order_id"] as string) ?? null,
        channel: String(row["channel"] ?? ""),
        kind: String(row["kind"] ?? ""),
        attempt: Number(row["attempt"] ?? 1),
        status: String(row["status"] ?? ""),
        detail: String(row["detail"] ?? ""),
      };
    });
  });

/** Envía un aviso de prueba por los canales activos. */
export const notifyTest = createServerFn({ method: "POST" })
  .validator((d: unknown) => codeSchema.parse(d))
  .handler(async ({ data }) => {
    const { requireAdminCode, loadSettings, notifyOrder, withinSchedule } = await import(
      "./notify.server"
    );
    await requireAdminCode(data.code);
    const settings = await loadSettings();
    const demo: CloudOrder = {
      id: "00000000-0000-0000-0000-000000000000",
      createdAt: new Date().toISOString(),
      catalogId: "prueba",
      catalogName: "Prueba",
      serviceName: "Aviso de prueba",
      total: 0,
      items: [{ name: "Aviso de prueba", price: 0 }],
      message: "Este es un aviso de prueba de MA².",
      link: "",
      recipient: "",
      status: "nuevo",
      notifiedAt: null,
      notifyAttempts: 0,
      attendedAt: null,
    };
    const results: string[] = [];
    if (!withinSchedule(settings))
      results.push("Aviso: estás fuera del horario configurado (se envió de todos modos)");
    // No se actualiza ningún pedido real: se envía directamente por canal.
    const detail = await notifyOrder(demo, settings, false, "prueba").catch((e: unknown) => [
      String(e),
    ]);
    return { results: [...results, ...detail] };
  });

export const NOTIFY_DEFAULTS = DEFAULT_SETTINGS;

/** Valida la integración de Alexa enviando una prueba y la guarda si funciona. */
export const notifyVerifyAlexa = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    codeSchema
      .extend({
        provider: z.enum(["voicemonkey", "virtualbuttons", "webhook", "custom"]),
        token: z.string().trim().max(1000).default(""),
        device: z.string().trim().max(120).default(""),
        webhookUrl: z.string().trim().max(1200).default(""),
        webhookSecret: z.string().max(1200).default(""),
        method: z.enum(["POST", "GET"]).default("POST"),
        bodyTemplate: z.string().max(6000).default('{"message":"{message}","event":"{event}","source":"MA2"}'),
        save: z.boolean().default(true),
        storeOnly: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; message: string }> => {
    const { requireAdminCode, sendAlexaText, admin, logEvent, loadSettings } = await import("./notify.server");
    await requireAdminCode(data.code);
    const current = await loadSettings();
    const profile = { token: data.token, device: data.device, webhookUrl: data.webhookUrl, webhookSecret: data.webhookSecret, method: data.method, bodyTemplate: data.bodyTemplate };
    const profiles = { ...current.alexaProfiles, [data.provider]: profile };
    if (data.storeOnly) {
      if (data.provider === current.alexaProvider) return { ok: false, message: "Para cambiar el método activo, prueba y guarda la integración." };
      const db = await admin();
      const { error } = await db.from("notification_settings").update({ alexa_profiles: profiles }).eq("id", 1);
      return error ? { ok: false, message: "No se pudo guardar el método" } : { ok: true, message: "Método guardado sin cambiar la integración activa" };
    }
    const result = await sendAlexaText(
      "Prueba de MA². Si escuchas esto, los avisos ya están conectados con Alexa.",
      {
        provider: data.provider,
        token: data.token,
        device: data.device,
        webhookUrl: data.webhookUrl,
        webhookSecret: data.webhookSecret,
        method: data.method,
        bodyTemplate: data.bodyTemplate,
        event: "prueba",
      },
    );
    await logEvent({
      orderId: null,
      channel: "alexa",
      kind: "prueba",
      attempt: 1,
      detail: result.message,
    });
    if (result.ok && data.save) {
      const db = await admin();
      const { error } = await db
        .from("notification_settings")
        .update({
          channel_alexa: true,
          alexa_provider: data.provider,
          alexa_profiles: profiles,
          ...(data.provider !== "voicemonkey" ? { channel_alexa_app: false } : {}),
          alexa_token: data.token.trim(),
          alexa_device: data.device.trim(),
          alexa_webhook_url: data.webhookUrl.trim(),
          alexa_webhook_secret: data.webhookSecret,
          alexa_method: data.method,
          alexa_body_template: data.bodyTemplate,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1);
      if (error) return { ok: false, message: `Se validó, pero no se pudo guardar: ${error.message}` };
    }
    return result;
  });
