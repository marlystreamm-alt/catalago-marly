export function providerNameKey(value: string) {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function sameProvider(left: string, right: string) {
  const alias = (value: string) => {
    const key = providerNameKey(value);
    if (["yas", "yasmin", "yassmine"].includes(key)) return "yasmin";
    if (["monky", "monky 2 0"].includes(key)) return "monky";
    return key;
  };
  return Boolean(alias(left)) && alias(left) === alias(right);
}

const yasmin =
  "Plataforma: {{plataforma}} ({{tipo_corto}}) // Falla: {{falla}}\n✉️: {{correo}}\n🗝️: {{contraseña}}\nFecha de entrega: {{entrega}}";
const monkyRoman =
  "Plataforma: {{plataforma}}\nCorreo: {{correo}}\nFecha de compra: {{compra}}\nFecha de falla: {{fecha_falla}}\nProblema: {{falla}}";
const standard =
  "Plataforma: {{plataforma}} · {{tipo}}\nCorreo: {{correo}}\nFalla: {{falla}}\nFecha de compra: {{compra}}\nFecha de entrega: {{entrega}}\nFecha de falla: {{fecha_falla}}";

export function providerReportTemplate(name: string) {
  if (sameProvider(name, "Yasmin")) return yasmin;
  return sameProvider(name, "Monky") || sameProvider(name, "Román") ? monkyRoman : standard;
}

export function buildProviderReport(
  template: string,
  fields: Record<string, string>,
  includePassword: boolean,
) {
  return template
    .split("\n")
    .filter((line) => includePassword || !line.includes("{{contraseña}}"))
    .map((line) => line.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) => fields[key] || "Sin dato"))
    .join("\n")
    .trim();
}

export function providerCreditCents(value: string | undefined) {
  if (!value?.trim()) return 0;
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value.trim()))
    throw new Error("Revisa el saldo anterior de este proveedor.");
  return Math.round(Number(value.trim()) * 100);
}

export function providerWarrantyEnd(date: string | null, days: string | undefined) {
  if (!date || !days || !/^\d{1,4}$/.test(days)) return "";
  const start = new Date(date + "T12:00:00Z");
  if (!Number.isFinite(start.getTime())) return "";
  start.setUTCDate(start.getUTCDate() + Number(days));
  return start.toISOString().slice(0, 10);
}
