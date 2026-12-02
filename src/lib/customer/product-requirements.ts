import { z } from "zod";

export const requestFieldTypes = ["text", "email", "curp", "rfc", "nss", "observations", "pdf", "image", "attachment"] as const;
export const requestFieldLabels: Record<typeof requestFieldTypes[number], string> = {
  text: "Otro dato", email: "Correo electrónico", curp: "CURP", rfc: "RFC", nss: "NSS",
  observations: "Observaciones", pdf: "PDF", image: "Imagen", attachment: "PDF o imagen",
};

const imageAttachmentTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const attachmentMimeTypes = ["application/pdf", ...imageAttachmentTypes] as const;

export const requestAttachmentTypes = {
  pdf: [attachmentMimeTypes[0]],
  image: imageAttachmentTypes,
  attachment: attachmentMimeTypes,
} as const;

export function allowedRequestAttachmentTypes(type: typeof requestFieldTypes[number]): readonly string[] | undefined {
  if (type === "pdf" || type === "image" || type === "attachment") return requestAttachmentTypes[type];
}

const fieldSchema = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(1).max(60).regex(/^[^\r\n]+$/),
  type: z.enum(requestFieldTypes),
  required: z.boolean(),
});
export const productRequirementsSchema = z.object({
  eta: z.string().trim().max(80),
  fields: z.array(fieldSchema).max(10),
}).refine(({ fields }) => fields.filter(field => allowedRequestAttachmentTypes(field.type)).length <= 2,
  "Puedes agregar hasta dos campos de archivos por producto."
).refine(({ fields }) => new Set(fields.map(f => f.id)).size === fields.length &&
  new Set(fields.map(f => f.label.normalize("NFKC").toLowerCase())).size === fields.length &&
  new Set(fields.filter(f => f.type !== "text").map(f => f.type)).size === fields.filter(f => f.type !== "text").length,
  "Cada requisito debe tener un nombre distinto y los campos estándar solo pueden agregarse una vez.");

export type ProductRequirements = z.infer<typeof productRequirementsSchema>;
export const requestAttachmentSchema = z.object({
  name: z.string().min(1).max(180).regex(/^[^\r\n]+$/),
  type: z.enum(attachmentMimeTypes),
  dataUrl: z.string().max(1_334_000),
});
export type RequestAttachment = z.infer<typeof requestAttachmentSchema>;
export const requestValueSchema = z.union([z.string().trim().max(400), requestAttachmentSchema]);

export function validateRequestText(type: ProductRequirements["fields"][number]["type"], value: string) {
  if (type === "email") return z.string().email().max(160).safeParse(value).success;
  if (type === "curp") return /^[A-Z]{4}\d{6}[A-Z]{6}[A-Z0-9]\d$/i.test(value);
  if (type === "rfc") return /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(value);
  if (type === "nss") return /^\d{11}$/.test(value);
  return type === "text" || type === "observations";
}
