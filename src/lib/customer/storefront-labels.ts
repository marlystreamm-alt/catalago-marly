type Variant = {name:string;kind:string;months:number};

export function storefrontVariantLabel(product:Variant,family:string) {
  const duration = product.months>0 ? `${product.months} ${product.months===1?"mes":"meses"}` : "";
  const normalize=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  let plan=product.name
    .replace(/\b(?:por encargo|por invitaci[oó]n|agotado|solicitar)\b/gi,"")
    .replace(/\b(?:\d+\s*(?:mes(?:es)?|a[nñ]os?)|anual(?:es)?|mensual(?:es)?)\b/gi,"")
    .replace(/\b(?:cuenta completa|completa|perfil)\b/gi,"")
    .replace(/^[\s·–-]+|[\s·–-]+$/g,"").replace(/\s+/g," ");
  if(normalize(family)==="canva")plan="";
  else if(normalize(family)==="hbo max")plan=plan.replace(/^(?:hbo(?:\s+max)?|max)\s*/i,"");
  else if(normalize(plan)===normalize(family))plan="";
  else if(plan.toLowerCase().startsWith(family.toLowerCase()+" "))plan=plan.slice(family.length).trim();
  const kind=/^microsoft(?: 365)?$/i.test(family)?"Links":product.kind==="complete"?"Completa":product.kind==="profile"?"Perfil":"";
  return [plan,kind,duration].filter(Boolean).join(" · ")||family;
}

export function storefrontDeviceLabel(product:Variant,family:string) {
  if(family!=="HBO Max")return "";
  return product.kind==="complete"?"4–5 dispositivos":product.kind==="profile"?"1 dispositivo":"";
}
