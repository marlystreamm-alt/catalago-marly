import { phoneNumber, validWhatsApp } from "../workspace/model.ts";
import { packageCredentials } from "./registration.ts";
import type { StockItem } from "./types";

type PanelStock = Pick<StockItem, "stockKind" | "parentStockId" | "accountType" | "panelUrl" | "panelUsername" | "panelPassword">;

export function canShareStockPanel(item: PanelStock, priceTier?: string) {
  return priceTier === "reseller" &&
    item.stockKind === "complete" && !item.parentStockId && item.accountType !== "split_parent";
}

export function stockPanelFields(item: PanelStock, priceTier?: string) {
  const allowed = canShareStockPanel(item, priceTier);
  return {
    link: allowed ? item.panelUrl : "",
    panelUsername: allowed ? item.panelUsername : "",
    panelPassword: allowed ? item.panelPassword : "",
  };
}

export function isMicrosoftInvitation(item: Pick<StockItem, "platform" | "username">) {
  return ["microsoft", "microsoft 365"].includes(item.platform.trim().toLowerCase()) &&
    /^https:\/\/aka\.ms\/\S+$/i.test(item.username.trim());
}

export function stockCredentialsText(item: Pick<StockItem, "platform" | "username" | "password" | "profileName" | "profilePin" | "packageAccesses">) {
  if(item.packageAccesses?.length) return "📦 " + item.platform + "\n" + packageCredentials(item.packageAccesses);
  const invitation = isMicrosoftInvitation(item);
  return [
    `📺 ${item.platform}`,
    item.username && (invitation ? `🔗: ${item.username}` : `✉️: ${item.username}`),
    !invitation && item.password && `🔑: ${item.password}`,
    item.profileName && `👤: ${item.profileName}`,
    item.profilePin && `🔢: ${item.profilePin}`,
  ].filter(Boolean).join("\n");
}

export function stockDeliveryAccess(
  item: PanelStock & Pick<StockItem, "platform" | "username" | "password">,
  priceTier?: string,
) {
  if (isMicrosoftInvitation(item)) {
    return { ...stockPanelFields(item), link: item.username.trim(), username: "", password: "" };
  }
  return { ...stockPanelFields(item, priceTier), username: item.username, password: item.password };
}

export function credentialsWhatsAppUrl(phone: string, text: string) {
  if (!validWhatsApp(phone) || !text.trim()) return "";
  return "https://wa.me/" + phoneNumber(phone) + "?text=" + encodeURIComponent(text);
}
