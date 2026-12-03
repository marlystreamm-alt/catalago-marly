import { decryptPayload, encryptPayload } from "@/lib/deliveries/deliveries.server";
import { opsDB } from "@/lib/workspace/operations.server";
import { bankTransferDetails, type BankTransferDetails } from "./settings";

const channelFor = (businessId: string) => `martgor_shop_payment:${businessId}`;

export async function loadShopPayment(businessId: string): Promise<BankTransferDetails | null> {
  const { data, error } = await opsDB().from("notification_log").select("detail")
    .eq("channel", channelFor(businessId)).eq("kind", "bank_transfer")
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(1).maybeSingle();
  if (error) throw new Error("No se pudieron cargar los datos de transferencia.");
  if (!data) return null;
  const saved = await decryptPayload<unknown>(String(data.detail));
  return saved === null ? null : bankTransferDetails.parse(saved);
}

export async function saveShopPayment(businessId: string, details: BankTransferDetails | null) {
  const { error } = await opsDB().from("notification_log").insert({
    channel: channelFor(businessId), kind: "bank_transfer", status: details ? "active" : "hidden",
    detail: await encryptPayload(details),
  });
  if (error) throw new Error("No se pudieron guardar los datos de transferencia.");
}
