import { compareCatalogProducts, platformFamily } from "@/lib/stock/master-products";
import { useEffect,useState } from "react";
import { Search,ShoppingBag,ShieldCheck,ArrowLeft,X,LayoutGrid,User,Users,FileText,Receipt,HeartPulse,Home,ClipboardList,Link2 } from "lucide-react";
import { mainStoreLink } from "@/lib/catalog/links";
import { storefrontLoad,storefrontRequest } from "@/lib/customer/storefront.functions";
import { appearanceStyle, normalizeAppearance } from "@/lib/appearance/theme";
import { toast } from "sonner";
import { procedureFields, procedureMethods, requestGuide, serviceDelivery, serviceSection, serviceSections } from "@/lib/customer/service-request";
type Data=Awaited<ReturnType<typeof storefrontLoad>>;
type Product=Data["products"][number];
const money=(c:number)=>new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN",maximumFractionDigits:2}).format(c/100);
const manual=(p:Product)=>p.kind.startsWith("catalog-request-");
const sectionIcons={all:LayoutGrid,profile:User,complete:Users,actas:FileText,sat:Receipt,imss:HeartPulse,infonavit:Home,otros:ClipboardList,links:Link2} as const;
const sectionFilters=[["all","Todo"] as const,...serviceSections];

export function ProductCover({image,name}:{image?:string;name:string}) {
  const [failedImage,setFailedImage]=useState("");
  return <div className="ma2-product-cover ma2-product-image"><div className="ma2-product-image-inner">{image&&/^(https:\/\/|data:image\/|\/(?!\/))/.test(image)&&failedImage!==image?<img src={image} alt={name} loading="lazy" onError={()=>setFailedImage(image)}/>:<ShoppingBag className="size-8 text-primary" aria-hidden="true"/>}</div></div>;
}
export function ProductSpecs({kind,months,warrantyDays}:{kind:string;months:number;warrantyDays?:number}) {
  if(kind==="catalog-request-tramites")return null;
  const streaming=kind==="profile"||kind==="complete";
  const rows: [string,string][]=[];
  if(streaming){
    rows.push(["Modalidad",kind==="profile"?"Perfil":"Cuenta completa"]);
    rows.push(["Dispositivos",kind==="profile"?"1 dispositivo":"4–5 dispositivos (según plan)"]);
  }
  if(months>0)rows.push(["Duración",`${months} ${months===1?"mes":"meses"}`]);
  if(warrantyDays!=null&&warrantyDays>0)rows.push(["Garantía",`${warrantyDays} ${warrantyDays===1?"día":"días"}`]);
  return <dl className="space-y-1 text-xs leading-snug">{rows.map(([label,value])=><div key={label} className="break-words"><dt className="inline font-semibold">{label}:</dt>{" "}<dd className="inline text-muted-foreground">{value}</dd></div>)}</dl>;
}
const fiscalVariant=(name:string)=>/constancia de situaci[oó]n fiscal.*sin constancia/i.test(name)?"Sin constancia previa":/constancia de situaci[oó]n fiscal.*con constancia/i.test(name)?"Con constancia previa":"";
const fiscalTitle=(name:string)=>fiscalVariant(name)?"Constancia de Situación Fiscal":name;
function PlatformCard({ product, choose }: { product: Product; choose: (product: Product) => void }) {
  const name=product.name;
  const available=manual(product)||product.available>0;
  return <article className="seller-card ma2-shop-card flex min-w-0 flex-col gap-3">
    <ProductCover image={product.image} name={name}/>
    <h3 className="ma2-shop-title ma2-card-name">{fiscalTitle(name)}</h3>
    {fiscalVariant(name)&&<p className="text-xs font-semibold text-muted-foreground">{fiscalVariant(name)}</p>}
    <ProductSpecs kind={product.kind} months={product.months} warrantyDays={product.warrantyDays}/>
    <p className="ma2-card-delivery">{serviceDelivery(product)}</p>
    <strong className="ma2-shop-price mt-auto text-primary">{money(product.priceCents)}</strong>
    <button type="button" className="ma2-shop-action ma2-card-action rounded-xl bg-primary text-sm font-bold text-primary-foreground" onClick={() => choose(product)}>{manual(product)||!available?"Solicitar":"Comprar"}</button>
  </article>;
}
export function Storefront({embedded=false,onSelect,onPurchase,preview=false}:{embedded?:boolean;onSelect?:(key:string,name:string)=>void;onPurchase?:()=>void;preview?:boolean}={}){
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[filter,setFilter]=useState("all"),[query,setQuery]=useState(""),[selected,setSelected]=useState<Product|null>(null),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[requestId,setRequestId]=useState("");
  const [requestMethod,setRequestMethod]=useState("");
  const load=()=>{setError("");storefrontLoad().then(setData).catch(()=>setError("No pudimos cargar la tienda. Intenta nuevamente."));};
  useEffect(load,[]);
  const insufficientBalance=()=>{toast.error("Saldo insuficiente para solicitar este servicio.");};
  const products=data?.products.filter(p=>(!preview||(!manual(p)&&p.available>0))&&(filter==="all"||serviceSection(p.name,p.kind)===filter)&&(p.name + " " + platformFamily(p.name)).toLowerCase().includes(query.trim().toLowerCase())).sort(compareCatalogProducts)||[];
  const sections = serviceSections
    .map(([id, label]) => ({ id, label, products: products.filter(p => serviceSection(p.name,p.kind) === id) }))
    .filter(section => section.products.length > 0);
  const choose = (p: Product) => {
    if (!data) return;
    if (manual(p) || p.available === 0) {
      setSelected(p); setDone(false); setRequestMethod(""); setRequestId(crypto.randomUUID());
      return;
    }
    if (data.balanceCents < p.priceCents) { insufficientBalance(); return; }
    if (onSelect) onSelect(p.key,p.name);
    else location.assign(mainStoreLink("tienda",p.name,p.key));
  };
  const selectedGuide = selected ? requestGuide(selected.name) : null;
  const streamingRequest = selected?.kind==="profile" || selected?.kind==="complete";
  const isProcedure = selected?.kind==="catalog-request-tramites";
  const selectedSection = selected ? serviceSection(selected.name, selected.kind) : "";
  const actaRequest = isProcedure && selectedSection==="actas";
  const methods = isProcedure && selected ? procedureMethods(selected.name) : [];
  const method = requestMethod || methods[0]?.key || "";
  const requestFields = isProcedure && selected ? procedureFields(selected.name,method) : [];
  const structuredFields = requestFields.length>0;
  const inputStyle="mt-1 block w-full min-w-0 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-base font-normal text-foreground focus:outline-none focus:ring-1 focus:ring-primary";
  const canRequest = Boolean(data && selected && data.balanceCents >= selected.priceCents);
  return <div className={embedded?"":"seller-app ma2-unified pb-24"} style={embedded?undefined:appearanceStyle(normalizeAppearance(data?.appearance))} data-season={embedded?undefined:normalizeAppearance(data?.appearance).season}>
    {!embedded&&<header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4"><a href={mainStoreLink()} className="flex items-center gap-2 font-black text-xl"><span className="seller-logo">{normalizeAppearance(data?.appearance).logoImage?<img src={normalizeAppearance(data?.appearance).logoImage} alt="MA²" className="h-full w-full object-contain"/>:"MA²"}</span><span>MA² <small className="block text-[10px] font-semibold text-muted-foreground">TIENDA DIGITAL</small></span></a><div className="flex gap-2"><a className="rounded-xl border px-3 py-2 text-sm font-bold" href={mainStoreLink("cuenta")}>Mi cuenta</a><a className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground" href={mainStoreLink("saldo")}>Mi saldo</a></div></div></header>}
    <div className={embedded?"":"mx-auto max-w-6xl px-4"}>
      <section id={preview?undefined:"productos"} className="scroll-mt-24 space-y-4 py-4">{!preview&&<><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="ma2-shop-title text-2xl">Explora la tienda</h2>{data?.role==="reseller"&&<span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">Precio revendedor</span>}</div><label className="flex items-center gap-2 rounded-xl border bg-card p-3"><Search size={20}/><input className="w-full bg-transparent outline-none" placeholder="Busca Disney, Netflix, Canva…" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="grid grid-cols-3 gap-2 pb-1 sm:grid-cols-4 lg:grid-cols-5">{sectionFilters.map(([k,l])=>{const Icon=sectionIcons[k];return <button key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(k)} className={`flex min-h-[57px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1.5 text-center text-xs font-bold shadow-sm transition-colors sm:text-sm ${filter===k?"border-primary bg-primary text-primary-foreground":"border-border bg-card text-foreground"}`}><Icon aria-hidden="true" className="size-5 shrink-0"/><span className="leading-tight">{l}</span></button>;})}</div></>}
      {error?<button onClick={load} className="text-red-700">{error} Reintentar</button>:!data?<p>Consultando productos…</p>:products.length===0?<p className="rounded-xl border bg-card p-5">No hay productos en esta selección.</p>:preview ? <div className="ma2-shop-grid">
        {products.slice(0,4).map(product => <PlatformCard key={product.key} product={product} choose={choose}/>)}
      </div> : sections.map(section => <section key={section.id} className="space-y-3 pb-4">
        <h3 className="ma2-shop-title text-lg">{section.label}</h3>
        <div className="ma2-shop-grid">
          {section.products.map(product => <PlatformCard key={product.key} product={product} choose={choose}/>)}
        </div>
      </section>)}</section>
      {!embedded&&<footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t py-5 text-xs text-muted-foreground"><span className="flex items-center gap-1"><ShieldCheck size={16}/> MA² · Gestión segura de pedidos</span><a href={mainStoreLink("cuenta")}>Iniciar sesión</a></footer>}
    </div>
    {selected&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-5">
      <div role="dialog" aria-modal="true" aria-labelledby="request-heading" className="flex max-h-[86dvh] w-full max-w-[340px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
        <header className="shrink-0 border-b border-border px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Regresar a la tienda" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-muted" disabled={busy} onClick={()=>setSelected(null)}><ArrowLeft className="size-4"/></button>
            <h2 id="request-heading" className="min-w-0 flex-1 text-center text-sm font-bold leading-tight">{fiscalTitle(selected.name)}</h2>
            <button type="button" aria-label="Cerrar solicitud" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-muted" disabled={busy} onClick={()=>setSelected(null)}><X className="size-4"/></button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-primary/10 px-3 py-2">
            <span className="text-xs text-muted-foreground">Entrega · {serviceDelivery(selected)}</span>
            <strong className="text-base font-extrabold text-primary">{money(selected.priceCents)}</strong>
          </div>
        </header>
        {done?<p className="p-4 text-sm">Pedido pagado con tu saldo. Puedes darle seguimiento en Mis compras.</p>:<form className="flex min-h-0 flex-col" key={selected.key} onSubmit={async e=>{
          e.preventDefault();if(busy)return;if(!canRequest){insufficientBalance();return;}
          const f=new FormData(e.currentTarget);
          if(selectedSection==="infonavit"&&!String(f.get("curp")??"").trim()&&!String(f.get("nss")??"").trim()){toast.error("Escribe el NSS o la CURP del titular.");return;}
          const details=structuredFields?requestFields.map(field=>({label:field.label,value:field.uppercase?String(f.get(field.key)??"").trim().toUpperCase():String(f.get(field.key)??"").trim()})).filter(field=>field.value).map(field=>`${field.label}: ${field.value}`).join("\n"):String(f.get("details")??"");
          setBusy(true);
          try{await storefrontRequest({data:{key:selected.key,name:typeof f.get("name")==="string"?String(f.get("name")):undefined,email:typeof f.get("email")==="string"?String(f.get("email")):undefined,phone:typeof f.get("phone")==="string"?String(f.get("phone")):undefined,details,requestId}});setDone(true);load();onPurchase?.();}
          catch(err){const message=err instanceof Error?err.message:"No se pudo pedir";if(/saldo insuficiente/i.test(message)){insufficientBalance();load();}else toast.error(message);}finally{setBusy(false);}
        }}>
          <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-3">
            <ProductSpecs kind={selected.kind} months={selected.months} warrantyDays={selected.warrantyDays}/>
            {(!actaRequest||!data?.hasContact)&&<div className="space-y-2">
              <h3 className="text-xs font-bold text-primary">Contacto</h3>
              {[...(streamingRequest||actaRequest?[]:[["name","Nombre","text"]]),...(isProcedure||streamingRequest?[]:[["email","Correo para activar el servicio","email"]]),["phone","WhatsApp de contacto","tel"]].map(([key,label,type])=><label key={key} className="block text-xs font-semibold">{label}<input name={key} type={type} required className={inputStyle}/></label>)}
            </div>}
            {structuredFields&&<fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-bold text-primary">Datos del trámite</legend>
              {fiscalVariant(selected.name)&&<p className="rounded-lg bg-primary/10 px-2.5 py-2 text-xs text-foreground">{fiscalVariant(selected.name)==="Con constancia previa"?"Ten a mano una constancia de situación fiscal anterior para consultar el IDCIF.":"No necesitas una constancia anterior. Ingresa el RFC y la CURP del titular."}</p>}
              {methods.length>0&&<label className="block text-xs font-semibold">Consultar con<select className={inputStyle} value={method} onChange={e=>setRequestMethod(e.target.value)}>{methods.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label>}
              {selectedSection==="infonavit"&&<p className="text-xs text-muted-foreground">Completa al menos uno: NSS o CURP.</p>}
              {requestFields.map(field=><label key={field.key} className="block text-xs font-semibold">{field.label}{field.required===false&&selectedSection!=="infonavit"&&<span className="font-normal text-muted-foreground"> (opcional)</span>}
                {field.type==="select"?<select name={field.key} required={field.required!==false} className={inputStyle}><option value="">Selecciona</option>{field.options?.map(option=><option key={option} value={option}>{option}</option>)}</select>:<input name={field.key} type={field.type??"text"} inputMode={field.numeric?"numeric":undefined} autoComplete="off" autoCapitalize={field.uppercase?"characters":undefined} spellCheck={false} minLength={field.min} maxLength={field.max} required={field.required!==false} pattern={field.numeric?`[0-9]{${field.min??1},${field.max??30}}`:undefined} className={inputStyle+(field.uppercase?" uppercase":"")}/>}
              </label>)}
              <p className="text-[10px] leading-snug text-muted-foreground">Solo datos del titular con su autorización. No compartas contraseñas ni códigos.</p>
            </fieldset>}
            {!structuredFields&&selectedGuide&&<label className="block text-xs font-semibold">Datos para el trámite<span className="block font-normal text-muted-foreground">{selectedGuide.requirements}</span><textarea name="details" rows={2} required maxLength={600} className={inputStyle}/></label>}
          </div>
          <footer className="shrink-0 space-y-2 border-t border-border px-4 py-3">
            {!canRequest?<p role="status" className="rounded-lg bg-destructive/10 px-2.5 py-2 text-xs text-destructive">Saldo insuficiente. Puedes consultar los requisitos.</p>:<p className="text-[10px] text-muted-foreground">Se descontará de tu saldo al confirmar.</p>}
            <button type="submit" disabled={busy||!canRequest} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{busy?"Enviando…":canRequest?"Solicitar":"Saldo insuficiente"}</button>
          </footer>
        </form>}
      </div>
    </div>}
  </div>;
}
