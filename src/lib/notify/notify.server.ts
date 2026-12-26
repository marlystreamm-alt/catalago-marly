import { expiryAlertPlatforms } from "@/lib/stock/profile-occupancy";
import { alexaOrderEvent, alexaRouting, pendingOrderChannels, readAlexaDestinations } from "./alexa-routing";
import { requestDetailsHeading } from "@/lib/customer/service-request";
import { extractVoiceMonkeyQuotaUntil } from "./quota";
/**
 * Lógica de avisos de pedidos (solo servidor).
 * Envía notificaciones push, correo, WhatsApp y Alexa respetando el horario configurado.
 */
import { ApplicationServerKeys, generatePushHTTPRequest, setWebCrypto } from "webpush-webcrypto";
import {
  DEFAULT_SETTINGS,
  EMPTY_ALEXA_PROFILE,
  type AlexaProfiles,
  type AlexaEventKey,
  type AlexaMethod,
  type AlexaProvider,
  type CloudOrder,
  type NotifySettings,
} from "./types";

type Row = Record<string, unknown>;

export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

let voiceMonkeyQuotaCache: { checkedAt: number; until: string | null } | null = null;
async function currentVoiceMonkeyQuotaUntil() {
  const now = Date.now();
  if (voiceMonkeyQuotaCache && now - voiceMonkeyQuotaCache.checkedAt < 60_000) {
    const until = voiceMonkeyQuotaCache.until;
    return until && Date.parse(until) > now ? until : null;
  }
  try {
    const db = await admin();
    const { data, error } = await db.from("notification_log").select("detail")
      .eq("channel", "alexa_app").eq("status", "pendiente")
      .order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    const until = extractVoiceMonkeyQuotaUntil((data ?? []).map(row => String(row.detail ?? "")), now);
    voiceMonkeyQuotaCache = { checkedAt: now, until };
    return until;
  } catch {
    voiceMonkeyQuotaCache = { checkedAt: now, until: null };
    return null;
  }
}

/* ------------------------------- Configuración ------------------------------ */

export function rowToSettings(row: Row | null): NotifySettings {
  if (!row) return { ...DEFAULT_SETTINGS };
  const s = (k: string, d: string) => (typeof row[k] === "string" ? (row[k] as string) : d);
  const b = (k: string, d: boolean) => (typeof row[k] === "boolean" ? (row[k] as boolean) : d);
  const destinations = readAlexaDestinations(row.alexa_events);
  return {
    enabled: b("enabled", true),
    channelPush: b("channel_push", true),
    channelEmail: b("channel_email", false),
    channelWhatsapp: b("channel_whatsapp", false),
    channelAlexa: b("channel_alexa", false),
    channelAlexaApp: b("channel_alexa_app", false),
    email: s("email", ""),
    whatsappNumber: s("whatsapp_number", ""),
    whatsappProvider: (["twilio", "whapi", "greenapi"] as const).includes(
      s("whatsapp_provider", "twilio") as any,
    )
      ? (s("whatsapp_provider", "twilio") as NotifySettings["whatsappProvider"])
      : "twilio",
    alexaProvider: (["voicemonkey", "virtualbuttons", "webhook", "custom"] as const).includes(
      s("alexa_provider", "voicemonkey") as AlexaProvider,
    )
      ? (s("alexa_provider", "voicemonkey") as AlexaProvider)
      : "voicemonkey",
    alexaToken: s("alexa_token", ""),
    alexaProfiles: (() => {
      const raw = row.alexa_profiles;
      const profiles: AlexaProfiles = {};
      if (raw && typeof raw === "object") {
        for (const provider of ["voicemonkey", "virtualbuttons", "webhook", "custom"] as const) {
          const profile = (raw as Record<string, unknown>)[provider];
          if (profile && typeof profile === "object") {
            const p = profile as Record<string, unknown>;
            const str = (key: keyof typeof EMPTY_ALEXA_PROFILE) => typeof p[key] === "string" ? String(p[key]) : EMPTY_ALEXA_PROFILE[key];
            profiles[provider] = { token: str("token"), device: str("device"), webhookUrl: str("webhookUrl"), webhookSecret: str("webhookSecret"), method: p.method === "GET" ? "GET" : "POST", bodyTemplate: str("bodyTemplate") };
          }
        }
      }
      return profiles;
    })(),
    alexaDevice: s("alexa_device", ""),
    alexaAppDevice: s("alexa_app_device", ""),
    alexaWebhookUrl: s("alexa_webhook_url", ""),
    alexaWebhookSecret: s("alexa_webhook_secret", ""),
    alexaMethod: s("alexa_method", "POST") === "GET" ? "GET" : "POST",
    alexaBodyTemplate: s(
      "alexa_body_template",
      '{"message":"{message}","event":"{event}","source":"MA2"}',
    ),
    alexaEvents: destinations.echo,
    alexaEventsApp: destinations.app,
    alexaOrderNewMessage: s(
      "alexa_order_new_message",
      "Tienes un nuevo pedido de {catalogo}. Revisa MA² Connect.",
    ),
    alexaOrderReminderMessage: s(
      "alexa_order_reminder_message",
      "Tienes un pedido pendiente de {catalogo}. Revisa MA² Connect.",
    ),
    repeatEnabled: b("repeat_enabled", true),
    repeatMinutes: Number(row["repeat_minutes"] ?? 15) || 15,
    quietStart: s("quiet_start", "08:00"),
    quietEnd: s("quiet_end", "00:00"),
    autoOffMidnight: b("auto_off_midnight", true),
    timezone: s("timezone", "America/Monterrey"),
    escalateEnabled: b("escalate_enabled", false),
    escalateMinutes: Number(row["escalate_minutes"] ?? 30) || 30,
    escalateChannel: (["push", "email", "whatsapp", "alexa"] as const).includes(
      s("escalate_channel", "whatsapp") as NotifySettings["escalateChannel"],
    )
      ? (s("escalate_channel", "whatsapp") as NotifySettings["escalateChannel"])
      : "whatsapp",
    hasCode: !!s("admin_code_hash", ""),
  };
}

export async function loadSettingsRow(plannerOnly=false): Promise<Row | null> {
  const db = await admin();
  const table=db.from("notification_settings");
  const {data}=plannerOnly
    ? await table.select("enabled,channel_push,quiet_start,quiet_end,auto_off_midnight,timezone").eq("id",1).maybeSingle()
    : await table.select("*").eq("id",1).maybeSingle();
  if(plannerOnly&&!data)throw Error("Configuración de agenda no disponible");
  return (data as Row) ?? null;
}

export async function loadSettings(plannerOnly=false): Promise<NotifySettings> {
  return rowToSettings(await loadSettingsRow(plannerOnly));
}

/** Procesa recordatorios y escalaciones pendientes desde una tarea del servidor. */
export async function runPendingReminders() {
  try { await (await import("@/lib/stock/stock.server")).expireStockReviews(); }
  catch (error) { console.error("No se pudieron actualizar cuentas sin renovación", error); }
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled")return {skipped:true,sent:0,escalated:0};
  const settings = await loadSettings();
  if (!settings.enabled || !withinSchedule(settings)) {
    return { skipped: true, sent: 0, escalated: 0 };
  }

  const db = await admin();
  let sent = 0;
  let escalated = 0;
  let renewals = 0;

  // Purchases received outside the configured schedule still get their initial
  // alert when the schedule opens, even if repeated reminders are disabled.
  const { data: freshOrders, error: freshError } = await db.from("orders").select("*")
    .eq("status", "nuevo").is("notified_at", null).order("created_at", { ascending: true }).limit(20);
  if (freshError) throw new Error(freshError.message);
  const firstNotice = new Set<string>();
  for (const row of freshOrders ?? []) {
    try {
      const order = rowToOrder(row as Record<string, unknown>);
      await notifyOrder(order, settings, false);
      firstNotice.add(order.id);
      sent++;
    }
    catch (error) { console.error("Aviso inicial pendiente falló:", error); }
  }

  const reminded = new Set<string>();
  if (settings.repeatEnabled) {
    const cutoff = new Date(Date.now() - settings.repeatMinutes * 60_000).toISOString();
    const { data, error } = await db
      .from("orders")
      .select("*")
      .eq("status", "nuevo")
      .lt("notified_at", cutoff)
      .order("created_at", { ascending: true })
      .limit(20);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      try {
        const order = rowToOrder(row as Record<string, unknown>);
        await notifyOrder(order, settings, true);
        reminded.add(order.id);
        sent += 1;
      } catch (error) {
        console.error("Recordatorio falló:", error);
      }
    }
  }

  if (settings.escalateEnabled) {
    const limit = new Date(Date.now() - settings.escalateMinutes * 60_000).toISOString();
    const { data } = await db
      .from("orders")
      .select("*")
      .eq("status", "nuevo")
      .is("escalated_at", null)
      .lt("created_at", limit)
      .order("created_at", { ascending: true })
      .limit(20);
    for (const row of data ?? []) {
      try {
        const order = rowToOrder(row as Record<string, unknown>);
        // A notice queued overnight is not yet an unattended alert when it first reaches a channel.
        if (firstNotice.has(order.id) && order.notifiedAt) continue;
        if (await escalateOrder(order, settings, reminded.has(order.id))) escalated += 1;
      } catch (error) {
        console.error("Escalamiento falló:", error);
      }
    }
  }

  try {
    renewals = await createCyberDocsRenewalAlerts(settings);
  } catch (error) {
    console.error("Alertas de renovación fallaron:", error);
  }
  try {
    renewals += await createPaidPurchaseRenewalAlerts(settings);
  } catch (error) { console.error("Alertas de compras con saldo fallaron:", error); }
  try {
    renewals += await createStockReviewAlert(settings);
  } catch (error) { console.error("Aviso de revisión de stock falló:", error); }

  await sendMorningStockNotice(settings).catch(() => console.warn("No se pudo procesar el aviso matutino de stock."));

  return { ok: true, sent, escalated, renewals };
}

function dateInTimezone(timezone: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    return year && month && day ? `${year}-${month}-${day}` : new Date().toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function daysBetweenDates(from: string, to: string) {
  const fromTime = Date.parse(`${from}T12:00:00Z`);
  const toTime = Date.parse(`${to}T12:00:00Z`);
  return Math.round((toTime - fromTime) / 86_400_000);
}

async function sendMorningStockNotice(settings: NotifySettings) {
  if (!settings.channelPush && !alexaRouting(settings, "morning_stock").any) return;
  const timezone = "America/Monterrey";
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(new Date());
  if (hour !== "08") return;

  const db = await admin();
  const today = dateInTimezone(timezone);
  const { purchaseRecordId } = await import("@/lib/customer/purchase-identity.server");
  const id = purchaseRecordId("notice", "morning-stock", today);
  const existing = await db.from("notification_log").select("id").eq("id", id).maybeSingle();
  if (existing.error || existing.data) return;

  const { DEFAULT_STOCK_MINIMUM, stockDashboardSummary } = await import("@/lib/stock/dashboard-summary");
  const batchSize = 500;
  const rows = [];
  for (let from = 0; ; from += batchSize) {
    const result = await db.from("stock_items")
      .select("id,platform,status,parent_stock_id,expires_on,delivered_on,cost,sale_price,renewal_status")
      .is("business_id", null).order("id").range(from, from + batchSize - 1);
    if (result.error) throw result.error;
    rows.push(...result.data);
    if (result.data.length < batchSize) break;
  }
  const minimum = await db.from("stock_alert_settings").select("minimum_per_platform")
    .eq("business_key","main").maybeSingle();
  if (minimum.error) throw minimum.error;
  const threshold = minimum.data?.minimum_per_platform ?? DEFAULT_STOCK_MINIMUM;
  const summary = stockDashboardSummary(rows, today, threshold);
  const low = summary.platforms.filter(platform => platform.available < threshold).length;

  const claim = await db.from("notification_log").upsert({
    id, channel: "push", kind: "morning_stock", status: "pending", detail: "Recordatorio matutino",
  }, { onConflict: "id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (claim.error) throw claim.error;
  if (!claim.data) return;

  let result = "No se pudo entregar el aviso";
  try {
    const body = low ? `${low} plataformas por debajo del mínimo. Revisa el inventario.` : "Revisa las cuentas disponibles y actualiza el inventario.";
    result = settings.channelPush ? await sendPushPayload({
      title: "Martgor · Actualiza tu stock",
      body,
      url: "/?panel=1",
      tag: "martgor-morning-stock",
    }) : "Avisos al teléfono desactivados";
    let summary = "";
    if (process.env.MA2_PLANNER === "enabled" && process.env.MA2_PLANNER_ALEXA === "enabled" && alexaRouting(settings,"morning_stock").any) {
      try {
        const pending = await db.from("ma2_planner").select("id",{count:"exact",head:true}).eq("due",today).eq("done",false);
        if (!pending.error && pending.count) summary = " Agenda de hoy. " + (await import("@/lib/planner/period")).spokenCount(pending.count);
      } catch { console.warn("planner_summary_unavailable"); }
    }
    await notifyAlexaEvent("morning_stock", body + summary);
  } finally {
    await db.from("notification_log").update({
      status: result.startsWith("Push enviado") ? "completed" : "failed",
      detail: result,
    }).eq("id", id);
  }
}

async function createStockReviewAlert(settings: NotifySettings) {
  const today=dateInTimezone(settings.timezone);
  const db=await admin();
  const counts=new Map<string,number>();
  const {opsDB}=await import("@/lib/workspace/operations.server");
  // Include child references even when the child is active or closed. A parent
  // can use "expired" as a container marker without being a sellable unit.
  const {data,error}=await opsDB().from("stock_items")
    .select("id,parent_stock_id,platform,status,account_type,renewal_status,expires_on")
    .is("business_id",null)
    .or(`parent_stock_id.not.is.null,expires_on.lt.${today},status.eq.expired`);
  if(error) throw error;
  for(const label of expiryAlertPlatforms(data || [],today)){
    counts.set(label,(counts.get(label)||0)+1);
  }
  if(!counts.size) return 0;
  const {purchaseRecordId}=await import("@/lib/customer/purchase-identity.server");
  const id=purchaseRecordId("notice","stock-review",today);
  const total=[...counts.values()].reduce((sum,count)=>sum+count,0);
  const summary=[...counts].map(([name,count])=>`${name} (${count})`).join(", ");
  const {data:row,error:insertError}=await db.from("orders").upsert({
    id,catalog_id:`stock-review-${today}`,catalog_name:"Vigencias de inventario",
    service_name:`${total} registros por revisar`,message:`${summary}. Revisa el acceso y actualiza la vigencia en inventario.`,
    link:"/?panel=1",recipient:"",status:"atendido",items:[{name:summary,price:0}],
  },{onConflict:"id",ignoreDuplicates:true}).select("*").maybeSingle();
  if(insertError) throw insertError;
  if(!row) return 0;
  await notifyOrder(rowToOrder(row as Row),settings,false,"evento");
  return 1;
}

async function createPaidPurchaseRenewalAlerts(settings: NotifySettings) {
  const db = await admin();
  const today = dateInTimezone(settings.timezone);
  const horizon = new Date(`${today}T12:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 3);
  const ops = await import("@/lib/workspace/operations.server");
  const { data, error } = await ops.opsDB().from("ma2_customer_orders").select("id,title,expires_on").is("business_id", null).gte("expires_on",today).lte("expires_on",horizon.toISOString().slice(0,10)).order("expires_on",{ascending:true}).limit(250);
  if (error) throw error;
  const { purchaseRecordId } = await import("@/lib/customer/purchase-identity.server");
  let count = 0;
  for (const order of data || []) {
    const id = purchaseRecordId("renewal", order.id, order.expires_on);
    const { data: row, error: insertError } = await db.from("orders").upsert({ id, catalog_id: `renewal-wallet-${order.id}-${order.expires_on}`, catalog_name: "Renovaciones", service_name: `Renovación próxima: ${order.title}`, message: "Una compra con saldo está por vencer. Revisa Pedidos y contacta al cliente.", link: "/?cat=pedidos", recipient: "", items: [{ name: "Renovación de suscripción", price: 0 }] }, { onConflict: "id", ignoreDuplicates: true }).select("*").maybeSingle();
    if (insertError) throw insertError;
    if (!row) continue;
    await notifyOrder(rowToOrder(row as Row), settings, true, "recordatorio");
    count++;
  }
  return count;
}

async function createCyberDocsRenewalAlerts(settings: NotifySettings) {
  const db = await admin();
  const today = dateInTimezone(settings.timezone);
  const horizon = new Date(`${today}T12:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 90);
  const horizonDate = horizon.toISOString().slice(0, 10);
  const { data, error } = await db
    .from("cyberdocs_orders")
    .select(
      "id,cyberdocs_order_id,client_name,service_name,expires_on,renewal_warning_days,renewal_alerted_for",
    )
    .eq("status", "completed")
    .or('renewal_status.is.null,renewal_status.not.in.("No renovó","Sin suscripción","Baja anticipada","No renovó · Validar cuenta")')
    .not("expires_on", "is", null)
    .gte("expires_on", today)
    .lte("expires_on", horizonDate)
    .order("expires_on", { ascending: true })
    .limit(250);
  if (error) throw new Error(error.message);

  let created = 0;
  for (const raw of data ?? []) {
    const row = raw as Row;
    const expiresOn = String(row["expires_on"] ?? "");
    const rawWarningDays = Number(row["renewal_warning_days"]);
    const warningDays = Math.max(
      0,
      Math.min(90, Number.isFinite(rawWarningDays) ? rawWarningDays : 3),
    );
    const days = daysBetweenDates(today, expiresOn);
    if (days < 0 || days > warningDays || row["renewal_alerted_for"] === expiresOn) continue;

    const serviceName = String(row["service_name"] ?? "Servicio");
    const clientName = String(row["client_name"] ?? "Cliente");
    const orderId = String(row["id"]);
    const { purchaseRecordId } = await import("@/lib/customer/purchase-identity.server");
    const { data: insertedNotification, error: insertError } = await db
      .from("orders")
      .upsert({
        id: purchaseRecordId("cyberdocs-renewal",orderId,expiresOn),
        catalog_id: `renewal-${orderId}-${expiresOn}`,
        catalog_name: "Renovaciones",
        service_name: `Renovación próxima: ${serviceName}`,
        total: 0,
        items: [{ name: serviceName, price: 0 }],
        message: `${clientName} vence ${days === 0 ? "hoy" : `en ${days} día(s)`}. Ofrece la renovación por WhatsApp.`,
        link: "/?cyberdocs=1",
        recipient: "",
      }, {onConflict:"id",ignoreDuplicates:true})
      .select("*")
      .maybeSingle();
    if (insertError) {
      console.error("No se creó el aviso de renovación:", insertError?.message);
      continue;
    }
    const notification = insertedNotification || (await db.from("orders").select("*").eq("id",purchaseRecordId("cyberdocs-renewal",orderId,expiresOn)).maybeSingle()).data;
    if (!notification) continue;

    const { error: updateError } = await db
      .from("cyberdocs_orders")
      .update({
        renewal_alerted_for: expiresOn,
        renewal_notification_order_id: notification.id,
        renewal_status: "Pendiente de contactar",
      })
      .eq("id", orderId);
    if (updateError) {
      console.error("No se enlazó el aviso de renovación:", updateError.message);
      continue;
    }
    if (!insertedNotification) continue;
    await db.from("cyberdocs_order_events").insert({
      order_id: orderId,
      action: "renewal_alert_created",
      actor: "system",
      detail: `Aviso automático ${days} día(s) antes del vencimiento ${expiresOn}`,
    });
    await notifyOrder(rowToOrder(notification as Row), settings, true, "recordatorio");
    created += 1;
  }
  return created;
}

/* --------------------------------- Horario --------------------------------- */

function minutesNow(timezone: string) {
  try {
    const parts = new Intl.DateTimeFormat("es-MX", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    return (h % 24) * 60 + m;
  } catch {
    const d = new Date();
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
}

function toMinutes(value: string, fallback: number) {
  const match = /^(\d{1,2}):(\d{2})$/.exec((value || "").trim());
  if (!match) return fallback;
  return (Number(match[1]) % 24) * 60 + Number(match[2]);
}

/** ¿Estamos dentro del horario en el que sí se avisa? */
export function withinSchedule(settings: NotifySettings) {
  const now = minutesNow(settings.timezone);
  const start = toMinutes(settings.quietStart, 8 * 60);
  const rawEnd = toMinutes(settings.quietEnd, 0);
  // "00:00" significa medianoche del día siguiente.
  const end = rawEnd === 0 ? 24 * 60 : rawEnd;
  if (settings.autoOffMidnight && rawEnd === 0 && now < start) return false;
  if (start <= end) return now >= start && now < end;
  // Horario que cruza la medianoche (ej. 20:00 a 06:00).
  return now >= start || now < end;
}

/* -------------------------------- Mensajes --------------------------------- */

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(n) ? n : 0);

export function orderTitle(order: CloudOrder, repeat: boolean) {
  if(order.catalogId==="customer-report")return repeat?"Reporte pendiente de atención":"MA² · Nuevo reporte de cliente";
  if(order.catalogId.startsWith("stock-review-")) return "MA² · Revisa las cuentas vencidas";
  return repeat ? "Pedido pendiente por atender" : "Tienes un pedido nuevo";
}

export function orderBody(order: CloudOrder) {
  if(order.catalogId==="customer-report")return order.serviceName+". "+order.message;
  if(order.catalogId.startsWith("stock-review-")) return `${order.serviceName}. ${order.message}`;
  const items = order.items?.length ? order.items.map((i) => i.name).join(", ") : order.serviceName;
  return `${order.catalogName}: ${items} · ${money(order.total)}`;
}

/* ---------------------------------- Push ----------------------------------- */

export async function ensureVapidConfig(createIfMissing = true) {
  setWebCrypto(globalThis.crypto);
  const db = await admin();
  const { data, error } = await db
    .from("notification_settings")
    .select("vapid_public_key,vapid_private_key,vapid_subject")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);

  const row = (data ?? {}) as Record<string, unknown>;
  const publicKey = String(row["vapid_public_key"] ?? "").trim();
  const privateKey = String(row["vapid_private_key"] ?? "").trim();
  const subject =
    String(row["vapid_subject"] ?? "mailto:marlystreamm@gmail.com").trim() ||
    "mailto:marlystreamm@gmail.com";

  const looksValidPublic =
    publicKey.length >= 80 && publicKey !== "undefined" && publicKey !== "null";
  const looksValidPrivate =
    privateKey.length >= 40 && privateKey !== "undefined" && privateKey !== "null";
  if (looksValidPublic && looksValidPrivate) return { publicKey, privateKey, subject };
  if (!createIfMissing) throw new Error("Las llaves push existentes no están disponibles.");

  // Generar el par con la misma librería que lo usa al enviar evita pares
  // VAPID incompatibles o llaves pegadas con formato incorrecto.
  const generated = await ApplicationServerKeys.generate();
  const json = await generated.toJSON();
  const next = {
    publicKey: String(json.publicKey).trim(),
    privateKey: String(json.privateKey).trim(),
    subject: "mailto:marlystreamm@gmail.com",
  };
  const { error: saveError } = await db
    .from("notification_settings")
    .update({
      vapid_public_key: next.publicKey,
      vapid_private_key: next.privateKey,
      vapid_subject: next.subject,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  if (saveError) throw new Error(saveError.message);
  return next;
}

async function sendPush(order: CloudOrder, repeat: boolean) {
  return sendPushPayload({
    title: orderTitle(order, repeat),
    body: orderBody(order),
    url: order.catalogId.startsWith("stock-review-") || order.catalogId==="customer-report" ? "/?panel=1" : "/?pedidos=1",
    tag: `pedido-${order.id}`,
  });
}

/** A backup alert uses the configured destinations without creating an order. */
export async function notifyBackupFailure({ urgent = false } = {}) {
  // Keep the existing critical backup channel unless explicitly disabled.
  if(process.env.MA2_AUTO_NOTIFICATIONS==="disabled")return false;
  const settings = await loadSettings();
  if (!settings.enabled) return false;
  const body = "Los intentos de respaldo de Martgor terminaron sin una copia verificada. Revisa el semáforo en MA².";
  const [alexa, push] = await Promise.allSettled([
    settings.channelAlexa || settings.channelAlexaApp
      ? notifyAlexaEvent("backup_failure", body, urgent)
      : Promise.resolve({ ok: false, skipped: true }),
    settings.channelPush ? sendPushPayload({
      title: "Urgente · Respaldo de Martgor",
      body,
      url: "/?panel=1",
      tag: "martgor-backup-failure",
    }, false) : Promise.resolve(""),
  ]);
  const alexaSent = alexa.status === "fulfilled" && alexa.value.ok && !alexa.value.skipped;
  const phoneSent = push.status === "fulfilled" && push.value.startsWith("Push enviado a ");
  console.info("martgor_backup_final_notice", { phoneSent, alexaSent });
  return settings.channelPush ? phoneSent : alexaSent;
}

async function sendPushPayload(message: { title: string; body: string; url: string; tag: string }, createKeys = true) {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled" && (message.tag!=="martgor-backup-failure" || process.env.MA2_AUTO_NOTIFICATIONS==="disabled"))return "Push desactivado";
  const db = await admin();
  const { data, error } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("active", true);
  if (error) throw new Error("No se pudieron consultar los dispositivos registrados.");
  const subs = (data ?? []) as Row[];
  if (!subs.length) return "Sin dispositivos registrados";
  const { publicKey, privateKey, subject } = await ensureVapidConfig(createKeys);
  const keys = await ApplicationServerKeys.fromJSON({ publicKey, privateKey });
  const payload = JSON.stringify(message);

  let ok = 0;
  for (const sub of subs) {
    try {
      const req = await generatePushHTTPRequest({
        applicationServerKeys: keys,
        payload,
        target: {
          endpoint: String(sub["endpoint"]),
          keys: { p256dh: String(sub["p256dh"]), auth: String(sub["auth"]) },
        },
        adminContact: subject,
        ttl: 60 * 60,
        urgency: "high",
      });
      const res = await fetchWithTimeout(req.endpoint, {
        method: "POST",
        headers: req.headers,
        body: req.body,
      });
      if (res.ok) ok += 1;
      else if (res.status === 404 || res.status === 410) {
        await db.from("push_subscriptions").delete().eq("endpoint", String(sub["endpoint"]));
      }
    } catch {
      console.warn("No se pudo entregar un aviso push.");
    }
  }
  return ok ? `Push enviado a ${ok} dispositivo(s)` : "No se pudo entregar el push";
}

/* --------------------------------- Correo ---------------------------------- */

async function sendEmail(order: CloudOrder, settings: NotifySettings, repeat: boolean) {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled")return "Avisos desactivados";
  const resendKey = process.env["RESEND_API_KEY"];
  if (!settings.email) return "Falta el correo del administrador";
  if (!resendKey) return "Correo no configurado (falta RESEND_API_KEY)";
  // Resend directo: evita depender del gateway de Lovable en producción.
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${resendKey}`,
    },
    body: JSON.stringify({
      from: process.env["RESEND_FROM"] || "MA² Avisos <onboarding@resend.dev>",
      to: [settings.email],
      subject: orderTitle(order, repeat),
      html: `<p><strong>${orderBody(order)}</strong></p><pre style="white-space:pre-wrap;font-family:inherit">${order.message}</pre>`,
    }),
  });
  if (!res.ok) return `Correo falló [${res.status}]: ${await res.text()}`;
  return "Correo enviado";
}

/* -------------------------------- WhatsApp --------------------------------- */

async function sendWhatsapp(order: CloudOrder, settings: NotifySettings, repeat: boolean) {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled")return "Avisos desactivados";
  if (!settings.whatsappNumber) return "Falta el número de WhatsApp";
  // MA² queda preparado para cambiar de proveedor sin tocar el resto del sistema.
  // Por ahora WhatsApp se mantiene opcional; Alexa, Alexa app y correo funcionan aparte.
  if (settings.whatsappProvider === "whapi")
    return "Whapi.Cloud preparado; falta agregar las credenciales del canal";
  if (settings.whatsappProvider === "greenapi")
    return "GREEN-API preparado; falta agregar las credenciales de la instancia";

  const lovableKey = process.env["LOVABLE_API_KEY"];
  const twilioKey = process.env["TWILIO_API_KEY"];
  const from = process.env["TWILIO_FROM_NUMBER"];
  if (!lovableKey || !twilioKey || !from) return "Twilio no configurado";
  const res = await fetch("https://connector-gateway.lovable.dev/twilio/Messages.json", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": twilioKey,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      To: settings.whatsappNumber,
      From: from,
      Body: `${orderTitle(order, repeat)}\n${orderBody(order)}`,
    }),
  });
  if (!res.ok) return `WhatsApp falló [${res.status}]: ${await res.text()}`;
  return "WhatsApp enviado";
}

/* ---------------------------------- Alexa ---------------------------------- */

export interface AlexaDispatchConfig {
  provider: AlexaProvider;
  token: string;
  device: string;
  webhookUrl?: string;
  webhookSecret?: string;
  method?: AlexaMethod;
  bodyTemplate?: string;
  event?: string;
}

function safeReplace(template: string, values: Record<string, string>) {
  let out = template;
  for (const [key, value] of Object.entries(values)) {
    out = out.split(`{${key}}`).join(value);
  }
  return out;
}

function safeExternalUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false as const, message: "La URL del webhook no es válida" };
  }
  if (url.protocol !== "https:") {
    return { ok: false as const, message: "Por seguridad, el webhook debe usar HTTPS" };
  }
  const host = url.hostname.toLowerCase();
  const privateHost =
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (privateHost) return { ok: false as const, message: "Ese destino privado no está permitido" };
  return { ok: true as const, url };
}

async function fetchWithTimeout(input: string | URL, init?: RequestInit) {
  return fetch(input, { ...init, signal: AbortSignal.timeout(10_000) });
}

/** Envía un texto o disparador hacia Alexa mediante el proveedor configurado. */
export async function sendAlexaText(
  text: string,
  config: AlexaDispatchConfig,
): Promise<{ ok: boolean; message: string }> {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled"||process.env.MA2_ALEXA!=="enabled")return {ok:false,message:"Alexa desactivada"};
  const message = text.trim();
  const token = config.token.trim();
  const device = config.device.trim();
  const event = (config.event || "evento").trim();
  try {
    if (config.provider === "voicemonkey") {
      if (!token) return { ok: false, message: "Falta el API Token de Voice Monkey" };
      if (!device) return { ok: false, message: "Falta el ID del Speaker de Voice Monkey" };
      const res = await fetchWithTimeout("https://api-v3.voicemonkey.io/announce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, device, speech: message, language: "es-MX" }),
      });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 220);
        if (res.status === 401 || res.status === 403)
          return { ok: false, message: "El API Token de Voice Monkey no es válido" };
        if (res.status === 404)
          return { ok: false, message: "No se encontró ese Speaker en Voice Monkey" };
        if (res.status === 429)
          return {
            ok: false,
            message:
              "Voice Monkey limitó temporalmente las solicitudes; intenta de nuevo en un momento",
          };
        return { ok: false, message: `Voice Monkey falló [${res.status}]: ${body}` };
      }
      return { ok: true, message: "Voice Monkey recibió el anuncio" };
    }

    if (config.provider === "virtualbuttons") {
      if (!token) return { ok: false, message: "Falta el Access Code de Virtual Buttons" };
      const n = Number(device || "1");
      if (!Number.isInteger(n) || n < 1 || n > 99)
        return { ok: false, message: "El botón virtual debe ser un número del 1 al 99" };
      const url = new URL("https://api.virtualbuttons.com/v1");
      url.searchParams.set("virtualButton", String(n));
      url.searchParams.set("accessCode", token);
      const res = await fetchWithTimeout(url, { method: "GET" });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 220);
        return { ok: false, message: `Virtual Buttons falló [${res.status}]: ${body}` };
      }
      return {
        ok: true,
        message: `Virtual Button ${n} activado; Alexa ejecutará la rutina vinculada`,
      };
    }

    const checked = safeExternalUrl(config.webhookUrl || "");
    if (!checked.ok) return checked;
    const headers: Record<string, string> = {};
    if (config.webhookSecret?.trim())
      headers.Authorization = `Bearer ${config.webhookSecret.trim()}`;

    if (config.provider === "webhook") {
      headers["Content-Type"] = "application/json";
      const res = await fetchWithTimeout(checked.url, {
        method: "POST",
        headers,
        body: JSON.stringify({ message, event, source: "MA2", sentAt: new Date().toISOString() }),
      });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 220);
        return { ok: false, message: `Webhook falló [${res.status}]: ${body}` };
      }
      return { ok: true, message: "Webhook enviado; la rutina compatible recibió el evento" };
    }

    const method: AlexaMethod = config.method === "GET" ? "GET" : "POST";
    const values = {
      message,
      event,
      token,
      device,
      source: "MA2",
    };
    if (method === "GET") {
      const url = new URL(checked.url);
      url.searchParams.set("message", message);
      url.searchParams.set("event", event);
      url.searchParams.set("source", "MA2");
      const res = await fetchWithTimeout(url, { method: "GET", headers });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 220);
        return { ok: false, message: `Integración personalizada falló [${res.status}]: ${body}` };
      }
      return { ok: true, message: "Integración personalizada recibió la prueba" };
    }

    const template =
      config.bodyTemplate?.trim() || '{"message":"{message}","event":"{event}","source":"MA2"}';
    const rendered = safeReplace(template, values);
    let body = rendered;
    headers["Content-Type"] = "application/json";
    try {
      body = JSON.stringify(JSON.parse(rendered));
    } catch {
      headers["Content-Type"] = "text/plain; charset=utf-8";
    }
    const res = await fetchWithTimeout(checked.url, { method: "POST", headers, body });
    if (!res.ok) {
      const responseBody = (await res.text()).slice(0, 220);
      return {
        ok: false,
        message: `Integración personalizada falló [${res.status}]: ${responseBody}`,
      };
    }
    return { ok: true, message: "Integración personalizada recibió la prueba" };
  } catch (error) {
    return { ok: false, message: `No se pudo conectar con Alexa: ${String(error)}` };
  }
}

/** Dispara una Rutina Trigger de Voice Monkey, separada del anuncio hablado del Echo. */
export async function sendAlexaAppTrigger(settings: NotifySettings) {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled"||process.env.MA2_ALEXA!=="enabled")return {ok:false,message:"Alexa desactivada"};
  if (!settings.channelAlexaApp) return { ok: true, message: "Alexa app desactivada" };
  const quotaUntil = await currentVoiceMonkeyQuotaUntil();
  if (quotaUntil) return { ok: false, message: `Alexa app omitida por cuota mensual de Voice Monkey hasta ${quotaUntil}` };
  const token = settings.alexaToken.trim();
  const device = settings.alexaAppDevice.trim();
  if (!token) return { ok: false, message: "Falta el API Token de Voice Monkey para Alexa app" };
  if (!device) return { ok: false, message: "Falta el ID de Routine Trigger para Alexa app" };
  try {
    const res = await fetchWithTimeout("https://api-v3.voicemonkey.io/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, device }),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 220);
      const until = extractVoiceMonkeyQuotaUntil([body], Date.now());
      if (until) voiceMonkeyQuotaCache = { checkedAt: Date.now(), until };
      return { ok: false, message: `Routine Trigger falló [${res.status}]: ${body}` };
    }
    return { ok: true, message: "Rutina de Alexa app activada" };
  } catch (error) {
    return { ok: false, message: `No se pudo activar la rutina de Alexa app: ${String(error)}` };
  }
}

function alexaConfigFromSettings(settings: NotifySettings, event: string): AlexaDispatchConfig {
  return {
    provider: settings.alexaProvider,
    token: settings.alexaToken,
    device: settings.alexaDevice,
    webhookUrl: settings.alexaWebhookUrl,
    webhookSecret: settings.alexaWebhookSecret,
    method: settings.alexaMethod,
    bodyTemplate: settings.alexaBodyTemplate,
    event,
  };
}

/** Test only Alexa using the saved settings, without creating an order. */
export async function testCyberDocsAlexa() {
  const settings = await loadSettings();
  const results: { channel: string; ok: boolean; message?: string }[] = [];
  const text = "Prueba de MA dos. Tienes un nuevo pedido de CyberDocs. Revisa el apartado de pedidos.";
  if (settings.channelAlexa) {
    const result = await sendAlexaText(text, alexaConfigFromSettings(settings, "order_new"));
    results.push({ channel: "Echo", ok: result.ok, message: result.message });
    await logEvent({ orderId: null, channel: "alexa", kind: "prueba", attempt: 1, detail: result.ok ? "Prueba CyberDocs aceptada por el proveedor" : "Prueba CyberDocs fallida" });
  }
  if (settings.channelAlexaApp) {
    const quotaUntil = await currentVoiceMonkeyQuotaUntil();
    if (quotaUntil) {
      results.push({ channel: "Alexa app", ok: false, message: `Pausada por cuota mensual hasta ${quotaUntil}` });
    } else {
      const result = await sendAlexaAppTrigger(settings);
      results.push({ channel: "Alexa app", ok: result.ok, message: result.message });
      await logEvent({ orderId: null, channel: "alexa_app", kind: "prueba", attempt: 1, detail: result.ok ? "Prueba CyberDocs aceptada por el proveedor" : result.message });
    }
  }
  return results;
}

/** Aviso de Alexa para eventos que no son pedidos (directorio, pago, suspensión, etc.). */
export async function notifyAlexaEvent(event: AlexaEventKey, text: string, urgent = false) {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled"||process.env.MA2_ALEXA!=="enabled")return {ok:true,skipped:true,message:"Alexa desactivada"};
  const settings = await loadSettings();
  const urgentBackup = urgent && event === "backup_failure";
  const routes = urgentBackup
    ? { echo: settings.channelAlexa, app: settings.channelAlexaApp, any: settings.channelAlexa || settings.channelAlexaApp }
    : alexaRouting(settings, event);
  if (!settings.enabled || !routes.any)
    return { ok: true, skipped: true, message: "Alexa omitida por configuración" };
  if (!urgentBackup && !withinSchedule(settings))
    return { ok: true, skipped: true, message: "Alexa omitida por horario" };
  const result = routes.echo
    ? await sendAlexaText(text, alexaConfigFromSettings(settings, event))
    : { ok: true, message: "Echo desactivado" };
  const quotaUntil = routes.app ? await currentVoiceMonkeyQuotaUntil() : null;
  const appEnabled = routes.app && !quotaUntil;
  const appResult = appEnabled
    ? await sendAlexaAppTrigger(settings)
    : quotaUntil
      ? { ok: false, skipped: true, message: `Alexa app omitida por cuota mensual hasta ${quotaUntil}` }
      : { ok: true, message: "Alexa app desactivada" };
  if (routes.echo)
    await logEvent({
      orderId: null,
      channel: "alexa",
      kind: "evento",
      attempt: 1,
      detail: `${event}: ${result.message}`,
    });
  if (appEnabled)
    await logEvent({
      orderId: null,
      channel: "alexa_app",
      kind: "evento",
      attempt: 1,
      detail: `${event}: ${appResult.message}`,
    });
  return {
    ok: urgentBackup ? (routes.echo && result.ok) || (appEnabled && appResult.ok) : result.ok && (!routes.app || appResult.ok),
    skipped: false, app: appResult, message: result.message,
  };
}

function renderAlexaOrderMessage(template: string, order: CloudOrder, repeat: boolean) {
  const items = order.items?.length ? order.items.map((i) => i.name).join(", ") : order.serviceName;
  const fallback = repeat
    ? "Tienes un pedido pendiente de {catalogo}. Revisa MA² Connect."
    : "Tienes un nuevo pedido de {catalogo}. Revisa MA² Connect.";
  const chosen=template.trim()||fallback;
  const origin=order.catalogName||"Pedido MA²";
  const sourceAware=chosen.includes("{catalogo}")?chosen:`Origen: ${origin}. ${chosen}`;
  return sourceAware
    .replaceAll("{catalogo}", origin)
    .replaceAll("{servicio}", order.serviceName || items || "pedido")
    .replaceAll("{producto}",items||"pedido")
    .replaceAll("{productos}", items || "pedido")
    .replaceAll("{total}", money(order.total));
}

async function sendAlexa(order: CloudOrder, settings: NotifySettings, repeat: boolean) {
  const event = alexaOrderEvent(order, repeat);
  if (!alexaRouting(settings, event).echo) return "Alexa omitida para este tipo de evento";
  if(event === "stock_review") {
    return (await sendAlexaText(`${order.serviceName}. Revisa las cuentas vencidas en MA².`,alexaConfigFromSettings(settings,"order_reminder"))).message;
  }

  const text = renderAlexaOrderMessage(
    repeat ? settings.alexaOrderReminderMessage : settings.alexaOrderNewMessage,
    order,
    repeat,
  );
  const r = await sendAlexaText(text, alexaConfigFromSettings(settings, event));
  return r.message;
}

/* -------------------------------- Orquestador ------------------------------- */

export function rowToOrder(row: Row): CloudOrder {
  return {
    id: String(row["id"]),
    createdAt: String(row["created_at"]),
    catalogId: String(row["catalog_id"] ?? ""),
    catalogName: String(row["catalog_name"] ?? ""),
    serviceName: String(row["service_name"] ?? ""),
    total: Number(row["total"] ?? 0),
    items: Array.isArray(row["items"]) ? (row["items"] as CloudOrder["items"]) : [],
    message: String(row["message"] ?? ""),
    link: String(row["link"] ?? ""),
    recipient: String(row["recipient"] ?? ""),
    status: row["status"] === "atendido" ? "atendido" : "nuevo",
    notifiedAt: (row["notified_at"] as string) ?? null,
    notifyAttempts: Number(row["notify_attempts"] ?? 0),
    attendedAt: (row["attended_at"] as string) ?? null,
  };
}

export type NotifyKind = "nuevo" | "recordatorio" | "escalamiento" | "prueba" | "evento";

const FAILED = /(fall|falta|no configurado|no se pudo|sin dispositivos|omitid|no es válido|no se encontró|limitó)/i;

/** Guarda una línea en el historial de avisos. */
export async function logEvent(entry: {
  orderId: string | null;
  channel: string;
  kind: NotifyKind;
  attempt: number;
  detail: string;
}) {
  try {
    const db = await admin();
    await db.from("notification_log").insert({
      order_id: entry.orderId,
      channel: entry.channel,
      kind: entry.kind,
      attempt: entry.attempt,
      status: FAILED.test(entry.detail) ? "pendiente" : "enviado",
      detail: entry.detail,
    });
  } catch (error) {
    console.error("No se pudo guardar el historial de avisos:", error);
  }
}

/** Envía por un solo canal y devuelve el detalle. */
export async function sendByChannel(
  channel: "push" | "email" | "whatsapp" | "alexa" | "alexa_app",
  order: CloudOrder,
  settings: NotifySettings,
  repeat: boolean,
) {
  if (channel === "push") return sendPush(order, repeat);
  if (channel === "email") return sendEmail(order, settings, repeat);
  if (channel === "whatsapp") return sendWhatsapp(order, settings, repeat);
  if (channel === "alexa_app") return alexaRouting(settings, alexaOrderEvent(order, repeat)).app ? (await sendAlexaAppTrigger(settings)).message : "Alexa app omitida para este tipo de evento";
  return sendAlexa(order, settings, repeat);
}

/** Envía el aviso por todos los canales activos y devuelve el detalle de cada uno. */
export async function notifyOrder(
  order: CloudOrder,
  settings: NotifySettings,
  repeat = false,
  kind: NotifyKind = repeat ? "recordatorio" : "nuevo",
): Promise<string[]> {
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled")return [];
  const quotaUntil = settings.channelAlexaApp ? await currentVoiceMonkeyQuotaUntil() : null;
  const dispatchSettings = quotaUntil ? { ...settings, channelAlexaApp: false } : settings;
  const attempt = order.notifyAttempts + 1;
  const orderId = kind === "prueba" ? null : order.id;
  const results: string[] = [];
  let accepted = false;
  const channels = [
    ["push", dispatchSettings.channelPush, "Push"],
    ["email", dispatchSettings.channelEmail, "Correo"],
    ["whatsapp", dispatchSettings.channelWhatsapp, "WhatsApp"],
    ["alexa", dispatchSettings.channelAlexa, "Alexa (Echo)"],
    ["alexa_app", dispatchSettings.channelAlexaApp, "Alexa app"],
  ] as const;

  const notificationOrder = { ...order, message: order.message.split(`\n${requestDetailsHeading}`)[0] };
  for (const [channel, on, label] of channels) {
    if (!on) continue;
    let detail: string;
    try { detail = await sendByChannel(channel, notificationOrder, dispatchSettings, repeat); }
    catch { detail = "No se pudo enviar por este canal"; }
    if (/^(Push enviado a \d+ dispositivo|Correo enviado$|WhatsApp enviado$|Voice Monkey recibió el anuncio$|Virtual Button \d+ activado;|Webhook enviado;|Integración personalizada recibió la prueba$|Rutina de Alexa app activada$)/.test(detail)) accepted = true;
    results.push(`${label}: ${detail}`);
    await logEvent({ orderId, channel, kind, attempt, detail });
  }
  if (quotaUntil) results.push(`Alexa app: omitida por cuota mensual hasta ${quotaUntil}`);
  if (!results.length) results.push("No hay canales activos");

  if (kind !== "prueba") {
    const db = await admin();
    await db
      .from("orders")
      .update({ ...(accepted ? { notified_at: new Date().toISOString() } : {}), notify_attempts: attempt })
      .eq("id", order.id);
  }

  return results;
}

/** Give an unattended order one escalation, including the selected phone and Alexa destinations. */
export async function escalateOrder(order: CloudOrder, settings: NotifySettings, alreadyReminded = false) {
  const appQuotaPaused = alexaRouting(settings, "order_reminder").app && Boolean(await currentVoiceMonkeyQuotaUntil());
  const channels = pendingOrderChannels(settings, alreadyReminded, appQuotaPaused);
  if (!channels.length && !alreadyReminded) return false;
  const db = await admin();
  const claim = await db.from("orders").update({ escalated_at: new Date().toISOString() })
    .eq("id", order.id).eq("status", "nuevo").is("escalated_at", null).select("id").maybeSingle();
  if (claim.error) throw claim.error;
  if (!claim.data) return false;

  const notice = { ...order, message: order.message.split(`\n${requestDetailsHeading}`)[0] };
  await Promise.all(channels.map(async channel => {
    const detail = await sendByChannel(channel, notice, settings, true).catch(() => "No se pudo enviar por este canal");
    await logEvent({ orderId: order.id, channel, kind: "escalamiento", attempt: order.notifyAttempts + 1, detail });
  }));
  return true;
}

/* ------------------------- Código de acceso admin --------------------------- */

const enc = new TextEncoder();

/**
 * Límite duro de iteraciones del runtime (Workers y Safari/iOS topan en 100 000).
 * Nunca debe ejecutarse PBKDF2 con un valor mayor: el runtime lanza error.
 */
const PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 100_000;

export async function hashCode(code: string, salt: string, iterations = PBKDF2_ITERATIONS) {
  const safeIterations = Math.min(Math.max(1, Math.floor(iterations)), MAX_PBKDF2_ITERATIONS);
  const key = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: safeIterations },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Código inicial opcional, configurado únicamente como secreto del servidor. */
const INITIAL_ADMIN_CODE = process.env.MA2_INITIAL_ADMIN_CODE?.trim() ?? "";

/**
 * Verifica el código del administrador. Una base nueva solo puede inicializarse
 * con un secreto privado configurado en el servidor; no existe un PIN público.
 */
export async function requireAdminPassword(code: string) {
  const trimmed = (code ?? "").trim();
  if (trimmed.length < 4) throw new Error("El código debe tener al menos 4 caracteres");

  const db = await admin();
  let row = await loadSettingsRow();
  let hash = String(row?.["admin_code_hash"] ?? "");
  let salt = String(row?.["admin_code_salt"] ?? "");

  if (!hash || !salt) {
    if (INITIAL_ADMIN_CODE.length < 6) {
      throw new Error(
        "El PIN de administración todavía no está configurado. Define MA2_INITIAL_ADMIN_CODE en Netlify.",
      );
    }
    const newSalt = randomSalt();
    const initialHash = await hashCode(INITIAL_ADMIN_CODE, newSalt);
    const { error } = await db
      .from("notification_settings")
      .upsert(
        { id: 1, admin_code_hash: initialHash, admin_code_salt: newSalt },
        { onConflict: "id" },
      );
    if (error) throw new Error(error.message);
    row = await loadSettingsRow();
    hash = String(row?.["admin_code_hash"] ?? initialHash);
    salt = String(row?.["admin_code_salt"] ?? newSalt);
  }

  if ((await hashCode(trimmed, salt)) === hash) {
    return { mustChangePassword: Boolean(row?.["admin_must_change"]) };
  }
  throw new Error("Código incorrecto");
}

/** Shared authorization for stock, orders, deliveries, sales and notifications. */
export async function requireAdminCode(credential: string) {
  const { verifyAdminCredential } = await import("@/lib/admin-credential");
  return verifyAdminCredential(credential, {
    password: requireAdminPassword,
    session: async (token) => {
      const { requireServerSession } = await import("@/lib/sessions.server");
      await requireServerSession(token);
      const row = await loadSettingsRow();
      return { mustChangePassword: Boolean(row?.["admin_must_change"]) };
    },
  });
}

// Push acceptance is recorded only for the current lease. Unconfirmed jobs remain retryable.
export async function plannerReminders(){
  if(process.env.MA2_AUTO_NOTIFICATIONS!=="enabled"||process.env.MA2_PLANNER!=="enabled"||
     process.env.MA2_PLANNER_REMINDERS!=="enabled")return;
  const settings=await loadSettings(true);
  if(!settings.enabled||!settings.channelPush||!withinSchedule(settings))return;
  const db=await admin();
  const {data,error}=await db.rpc("ma2_claim_reminders");
  if(error)throw Error("Agenda no disponible");
  const batch=data?.[0];
  if(!batch)return;
  let accepted=false;
  try{
    const result=await sendPushPayload({title:"Agenda MA²",body:"Consulta los pendientes de tu agenda.",url:"/?panel=1",tag:"ma2-agenda"},false);
    accepted=/^Push enviado a [1-9]\d* dispositivo\(s\)$/.test(result);
  }finally{
    // Retry only the receipt, never the push. A stale claim cannot update a newer lease.
    for(let attempt=0;attempt<2;attempt++){
      try{
        const ack=await db.rpc("ma2_finish_reminders",{p_claim:batch.claim,p_accepted:accepted});
        if(!ack.error){
          if(ack.data===batch.qty)break;
          throw new RangeError("Lote vencido o incompleto");
        }
      }catch(error){
        if(error instanceof RangeError)throw error;
      }
      if(attempt===1)throw Error("No se pudo confirmar el lote");
    }
  }
  if(!accepted)throw Error("Aviso sin confirmar");
}
