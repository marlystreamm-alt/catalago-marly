import { isCommercialPilot } from "@/lib/menus/pilot";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bankTransferDetails } from "./settings";

const access = z.object({ token: z.string().min(10).max(500) });

async function paymentShop(token: string) {
  const { requireOwnerCtx } = await import("@/lib/menus/menus.server");
  const { business, kind } = await requireOwnerCtx(token);
  if (kind !== "dueno" || business.serviceKind !== "store" || !business.features.payment_methods) {
    throw new Error("Los métodos de pago requieren permiso de la administración.");
  }
  if (isCommercialPilot(business.slug)) throw new Error("Martgor Piloto utiliza únicamente abonos de demostración.");
  return business.id;
}

export const shopPaymentLoad = createServerFn({ method: "POST" })
  .validator((value: unknown) => access.parse(value))
  .handler(async ({ data }) => {
    const businessId = await paymentShop(data.token);
    const { loadShopPayment } = await import("./shop-payment.server");
    return loadShopPayment(businessId);
  });

export const shopPaymentSave = createServerFn({ method: "POST" })
  .validator((value: unknown) => access.extend({ details: bankTransferDetails.nullable() }).parse(value))
  .handler(async ({ data }) => {
    const businessId = await paymentShop(data.token);
    const { saveShopPayment } = await import("./shop-payment.server");
    await saveShopPayment(businessId, data.details);
    return data.details;
  });
