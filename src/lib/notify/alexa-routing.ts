import { DEFAULT_ALEXA_EVENTS, type AlexaEventKey, type CloudOrder, type NotifySettings, type EscalateChannel } from "./types.ts";

function settingsObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readEvents(value: unknown, defaults: typeof DEFAULT_ALEXA_EVENTS) {
  const entries = settingsObject(value);
  const result = { ...defaults };
  for (const key of Object.keys(result) as AlexaEventKey[]) {
    if (typeof entries[key] === "boolean") result[key] = entries[key] as boolean;
  }
  return result;
}

export function readAlexaDestinations(value: unknown) {
  const legacy = settingsObject(value);
  const echo = readEvents(legacy, {
    ...DEFAULT_ALEXA_EVENTS,
    renewal_due: typeof legacy.order_new === "boolean" ? legacy.order_new : DEFAULT_ALEXA_EVENTS.renewal_due,
  });
  const app = readEvents(legacy.app, {
    ...echo, stock_review: false, morning_stock: false, backup_failure: false,
  });
  return { echo, app };
}

export function alexaRouting(settings: Pick<NotifySettings, "channelAlexa" | "channelAlexaApp" | "alexaEvents" | "alexaEventsApp">, event: AlexaEventKey) {
  const echo = settings.channelAlexa && settings.alexaEvents[event];
  const app = settings.channelAlexaApp && (settings.alexaEventsApp ?? settings.alexaEvents)[event];
  return { echo, app, any: echo || app };
}

export function alexaOrderEvent(order: Pick<CloudOrder, "catalogId">, repeat: boolean): AlexaEventKey {
  if (order.catalogId.startsWith("stock-review-")) return "stock_review";
  if (order.catalogId.startsWith("renewal-")) return "renewal_due";
  return repeat ? "order_reminder" : "order_new";
}

export function pendingOrderChannels(settings: NotifySettings, alreadyReminded: boolean, appQuotaPaused: boolean) {
  const channels = new Set<EscalateChannel | "alexa_app">();
  const routes = alexaRouting(settings, "order_reminder");
  if (!alreadyReminded) {
    if (settings.channelPush) channels.add("push");
    if (routes.echo) channels.add("alexa");
    if (routes.app && !appQuotaPaused) channels.add("alexa_app");
  }
  if (settings.escalateChannel === "email" && (!alreadyReminded || !settings.channelEmail)) channels.add("email");
  if (settings.escalateChannel === "whatsapp" && (!alreadyReminded || !settings.channelWhatsapp)) channels.add("whatsapp");
  return [...channels];
}
