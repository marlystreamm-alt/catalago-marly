export const serviceSections = [
  ["profile", "Perfiles"],
  ["complete", "Cuentas completas"],
  ["actas", "Actas"],
  ["sat", "SAT"],
  ["imss", "IMSS"],
  ["infonavit", "Infonavit"],
  ["otros", "Otros trámites"],
  ["links", "Links"],
] as const;

const normalize = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function serviceSection(name: string, kind: string) {
  if (kind === "profile" || kind === "complete") return kind;
  if (kind === "catalog-request-ia-creatividad") return "links";
  const key = normalize(name);
  if (key.startsWith("acta")) return "actas";
  if (/(?:fiscal|rfc|cumplimiento)/.test(key)) return "sat";
  if (key.includes("infonavit")) return "infonavit";
  if (/\b(?:imss|nss|st-4)\b/.test(key)) return "imss";
  return "otros";
}

const requestGuides = [
  [/^acta/, "15–25 min", "CURP o nombre completo, fecha y estado de registro."],
  [/^curp/, "15–25 min", "CURP, si ya la conoces, o nombre completo, fecha y estado de nacimiento."],
  [/fiscal.*sin constancia/, null, "RFC y CURP del titular para solicitar la localización del IDCIF."],
  [/fiscal.*con constancia|^constancia de situacion fiscal$/, "15–25 min", "RFC e IDCIF de tu constancia anterior."],
  [/opinion de cumplimiento/, "15–25 min", "RFC del titular. Si se requiere un paso adicional, te contactaremos."],
  [/localizacion de rfc/, "15–25 min", "CURP del titular."],
  [/datos fiscales/, "15–25 min", "RFC y código postal fiscal del titular."],
  [/nss.*2 hojas/, "15–25 min", "CURP del titular."],
  [/^nss|numero de seguridad social/, "15–25 min", "CURP del titular y NSS si ya lo conoces."],
  [/vigencia de derechos/, "15–25 min", "CURP y NSS del titular."],
  [/semanas cotizadas/, null, "CURP y NSS del titular."],
  [/no derechohabiencia/, "15–25 min", "CURP del titular."],
  [/dictamen.*st-4/, "1–40 min", "NSS del titular y tipo de dictamen, ST-4 o ST-3."],
  [/infonavit.*historico/, "1–3 horas", "NSS o número de crédito del titular."],
  [/infonavit.*(?:del mes|estado de cuenta|aviso de retencion)/, "1–5 horas", "NSS o número de crédito del titular."],
  [/infonavit.*saldo/, "1–3 horas", "NSS o número de crédito. Indica si quieres saldo sencillo o detallado."],
  [/infonavit.*consulta de datos/, "1–4 horas", "NSS del titular."],
  [/infonavit.*datos laborales/, "1–50 min", "NSS del titular."],
  [/infonavit.*registro/, "1–5 horas", "CURP, RFC y NSS del titular. Usa tu teléfono de contacto y el correo registrado en tu cuenta."],
  [/infonavit.*(?:recuperacion|reseteo)/, "1–3 horas", "NSS del titular."],
  [/infonavit.*desbloqueo/, "1–30 min", "NSS del titular."],
  [/^consulta repuve/, "15–25 min", "Placa o NIV del vehículo."],
  [/permiso.*guerrero/, "1–30 min", "Estado, tipo de permiso y datos del vehículo (marca, modelo, año y NIV)."],
  [/permiso.*puebla/, "10–60 min", "Estado, tipo de permiso y datos del vehículo (marca, modelo, año y NIV)."],
  [/permiso.*jalisco/, "10–90 min", "Estado, tipo de permiso y datos del vehículo (marca, modelo, año y NIV)."],
  [/permiso vehicular/, "1–50 min", "Estado, tipo de permiso y datos del vehículo (marca, modelo, año y NIV)."],
  [/^recomendacion laboral/, "1–50 min", "Nombre, puesto y periodo laboral. Los datos deben corresponder a la experiencia real."],
] as const;

export function requestGuide(name: string) {
  const key = normalize(name);
  const match = requestGuides.find(([pattern]) => pattern.test(key));
  return match ? { delivery: match[1] ?? "Por confirmar", requirements: match[2] } : null;
}

export function serviceDelivery(product: { name: string; kind: string; available: number }) {
  if (product.kind === "profile" || product.kind === "complete") {
    return product.available > 0 ? "Entrega inmediata" : "20–30 min";
  }
  return requestGuide(product.name)?.delivery ?? "Por confirmar";
}

export const requestDetailsHeading = "Datos para el trámite:";
