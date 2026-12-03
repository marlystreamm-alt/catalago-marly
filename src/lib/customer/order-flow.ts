/** Pedidos por encargo are fulfilled manually and never reserve an inventory unit. */
export function isStockFreeOrder(order: { sourceKey: string; sourceLabel: string; rawMessage?: string }) {
  return order.sourceKey === "web_catalog" && (
    order.sourceLabel.trim().toLowerCase() === "por encargo" ||
    /^Modalidad:[ \t]*Por encargo[ \t]*$/im.test(order.rawMessage || "")
  );
}

export const orderFlowLabels = {
  request: "Solicitud de trámite",
  manual: "Entrega manual",
} as const;
export type ManualOrderFlow = keyof typeof orderFlowLabels;
