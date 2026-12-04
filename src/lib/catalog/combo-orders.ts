const packageLabel = /\b(?:combos?|paquetes?|quintetos?|d[úu]os?)\b/i;

export function catalogCombo(catalogId: string, ...labels: (string | undefined)[]) {
  return (catalogId === "clientes" || catalogId === "revendedores") &&
    labels.some(label => Boolean(label && packageLabel.test(label)));
}

export function groupedMainOrder(order: {
  catalogId: string;
  serviceName: string;
  items: { name: string; orderMode?: string }[];
}) {
  return (order.catalogId === "clientes" || order.catalogId === "revendedores") &&
    (order.items.some(item => item.orderMode === "combo") ||
      catalogCombo(order.catalogId, order.serviceName, ...order.items.map(item => item.name)) ||
      order.items.length > 1 || order.items.some(item => /^\s*(?:[2-9]|\d{2,})\s*[x×]/i.test(item.name)));
}
