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
  [/^acta de matrimonio/, "15–25 min", "CURP de cualquiera de los cónyuges; puedes incluir el de ambos."],
  [/^acta/, "15–25 min", "CURP del titular."],
  [/^curp/, "15–25 min", "CURP, si ya la conoces, o nombre completo, fecha y estado de nacimiento."],
  [/fiscal.*sin constancia/, null, "RFC y CURP del titular para solicitar la localización del IDCIF."],
  [/fiscal.*con constancia|^constancia de situacion fiscal$/, "15–25 min", "RFC e IDCIF de tu constancia anterior."],
  [/opinion de cumplimiento/, "15–25 min", "RFC y CURP del titular."],
  [/localizacion de rfc/, "15–25 min", "CURP del titular."],
  [/datos fiscales/, "15–25 min", "RFC y CURP del titular."],
  [/nss.*2 hojas/, "15–25 min", "CURP del titular."],
  [/^nss|numero de seguridad social/, "15–25 min", "CURP del titular y NSS si ya lo conoces."],
  [/vigencia de derechos/, "15–25 min", "CURP y NSS del titular."],
  [/semanas cotizadas/, null, "CURP y NSS del titular."],
  [/no derechohabiencia.*imss/, "15–25 min", "CURP y NSS del titular."],
  [/no derechohabiencia/, "15–25 min", "CURP del titular."],
  [/dictamen.*st-4/, "1–40 min", "NSS del titular y tipo de dictamen, ST-4 o ST-3."],
  [/infonavit.*historico/, "1–3 horas", "NSS o CURP del titular."],
  [/infonavit.*(?:del mes|estado de cuenta|aviso de retencion)/, "1–5 horas", "NSS o CURP del titular."],
  [/infonavit.*saldo/, "1–3 horas", "NSS o CURP del titular y tipo de saldo."],
  [/infonavit.*consulta de datos/, "1–4 horas", "NSS o CURP del titular."],
  [/infonavit.*datos laborales/, "1–50 min", "NSS o CURP del titular."],
  [/infonavit.*registro/, "1–5 horas", "NSS o CURP del titular."],
  [/infonavit.*(?:recuperacion|reseteo)/, "1–3 horas", "NSS o CURP del titular."],
  [/infonavit.*desbloqueo/, "1–30 min", "NSS o CURP del titular."],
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

export function serviceDelivery(product: { name: string; kind: string; available: number; requestRequirements?: {eta: string} | null }) {
  if (product.kind === "profile" || product.kind === "complete") {
    return product.available > 0 ? "Entrega inmediata" : product.requestRequirements?.eta || "20–30 min";
  }
  if (product.requestRequirements?.eta) return product.requestRequirements.eta;
  return requestGuide(product.name)?.delivery ?? "Por confirmar";
}

export const requestDetailsHeading = "Datos para el trámite:";

export type ProcedureField={key:string;label:string;type?:"text"|"tel"|"date"|"select";min?:number;max?:number;numeric?:boolean;required?:boolean;options?:readonly string[];uppercase?:boolean};
const curp:ProcedureField={key:"curp",label:"CURP",min:18,max:18,uppercase:true};
const rfc:ProcedureField={key:"rfc",label:"RFC",min:12,max:13,uppercase:true};
const nss:ProcedureField={key:"nss",label:"Número de Seguro Social (NSS)",min:11,max:11,numeric:true};
const field=(key:string,label:string,max=80):ProcedureField=>({key,label,max});
export function procedureMethods(name:string){
  const key=normalize(name);
  if(/^curp/.test(key))return [{key:"known",label:"Tengo mi CURP"},{key:"identity",label:"No conozco mi CURP"}];
  if(/^consulta repuve/.test(key))return [{key:"plate",label:"Placa"},{key:"vin",label:"NIV del vehículo"}];
  return [];
}
export function procedureFields(name:string,method=""):ProcedureField[]{
  const key=normalize(name);
  const section=serviceSection(name,"catalog-request-tramites");
  if(/^acta de matrimonio/.test(key))return [{...curp,label:"CURP de cualquiera de los cónyuges"},{...curp,key:"curp2",label:"CURP del otro cónyuge",required:false}];
  if(/^acta/.test(key))return [curp];
  if(/^curp/.test(key))return method==="identity"?[field("full_name","Nombre completo del titular",120),{key:"birth_date",label:"Fecha de nacimiento",type:"date"},field("birth_state","Estado de nacimiento")]:[curp];
  if(section==="sat"){
    if(/localizacion de rfc/.test(key))return [curp];
    if(/fiscal.*con constancia|^constancia de situacion fiscal$/.test(key))return [rfc,{key:"idcif",label:"idCIF",max:30,uppercase:true}];
    return [rfc,curp];
  }
  if(section==="imss")return /^nss|numero de seguridad social/.test(key)?[curp,{...nss,required:false}]:[curp,nss];
  if(section==="infonavit"){
    const identifiers=[{...nss,required:false},{...curp,required:false}];
    if(/saldo/.test(key))return [...identifiers,{key:"balance_type",label:"Tipo de consulta",type:"select",options:["Saldo sencillo","Saldo detallado"]}];
    return identifiers;
  }
  if(/no derechohabiencia/.test(key))return [curp];
  if(/^consulta repuve/.test(key))return method==="vin"?[{key:"vin",label:"NIV",min:17,max:17,uppercase:true}]:[{key:"plate",label:"Placa",max:12,uppercase:true}];
  if(/permiso vehicular/.test(key))return [field("permit_type","Tipo de permiso",40),field("brand","Marca",40),field("model","Modelo",50),{key:"year",label:"Año",min:4,max:4,numeric:true},{key:"vin",label:"NIV",min:17,max:17,uppercase:true}];
  if(/^recomendacion laboral/.test(key))return [field("full_name","Nombre completo",120),field("position","Puesto",80),{key:"start_date",label:"Fecha inicial",type:"date"},{key:"end_date",label:"Fecha final",type:"date"}];
  return [];
}
