import { allowedRequestAttachmentTypes, validateRequestText, type ProductRequirements, type RequestAttachment } from "./product-requirements";

const signatures = {
  "application/pdf": /^255044462d/,
  "image/jpeg": /^ffd8ff/,
  "image/png": /^89504e470d0a1a0a/,
  "image/webp": /^52494646[0-9a-f]{8}57454250/,
};

export function validateConfiguredRequest(config: ProductRequirements, values: Record<string, string | RequestAttachment>) {
  const attachments: RequestAttachment[] = [];
  const lines: string[] = [];
  for (const field of config.fields) {
    const value = values[field.id];
    if (!value) {
      if (field.required) throw new Error(`Completa el campo «${field.label}».`);
      continue;
    }
    const allowedTypes = allowedRequestAttachmentTypes(field.type);
    if (allowedTypes) {
      if (typeof value === "string" || !allowedTypes.includes(value.type)) {
        throw new Error(`Selecciona un archivo válido para «${field.label}».`);
      }
      const prefix = `data:${value.type};base64,`;
      const encoded = value.dataUrl.slice(prefix.length);
      const bytes = Buffer.from(encoded, "base64");
      if (!value.dataUrl.startsWith(prefix) || bytes.toString("base64") !== encoded || bytes.length > 1_000_000 ||
          !signatures[value.type].test(bytes.subarray(0, 12).toString("hex"))) {
        throw new Error(`El archivo de «${field.label}» debe tener un formato válido y pesar hasta 1 MB.`);
      }
      attachments.push(value);
      continue;
    }
    if (typeof value !== "string" || !validateRequestText(field.type, value)) {
      throw new Error(`Revisa el campo «${field.label}».`);
    }
    lines.push(`${field.label}: ${value.replace(/[\r\n]+/g, " ")}`);
  }
  const details = lines.join("\n");
  if (details.length > 600) throw new Error("Reduce los datos del pedido a un máximo de 600 caracteres.");
  return { details, attachments };
}
