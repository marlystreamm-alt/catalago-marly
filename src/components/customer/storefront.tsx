import { groupPlatforms, platformFamily } from "@/lib/stock/master-products";
import { useEffect,useState } from "react";
import { Search,ShoppingBag,ShieldCheck,ArrowLeft,X,LayoutGrid,User,Users,FileText,Receipt,HeartPulse,Home,ClipboardList,Link2 } from "lucide-react";
import { mainStoreLink } from "@/lib/catalog/links";
import { storefrontLoad,storefrontRequest } from "@/lib/customer/storefront.functions";
import { appearanceStyle, normalizeAppearance } from "@/lib/appearance/theme";
import { toast } from "sonner";
import { storefrontVariantLabel,storefrontDeviceLabel } from "@/lib/customer/storefront-labels";
import { requestGuide, serviceDelivery, serviceSection, serviceSections } from "@/lib/customer/service-request";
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
function PlatformCard({ name, items, choose }: { name: string; items: Product[]; choose: (product: Product) => void }) {
  const [choice, setChoice] = useState("");
  const options=[...items].sort((a,b)=>a.months-b.months);
  const product = options.find(item => item.key === choice) ?? options.find(item => item.available || manual(item)) ?? options[0];
  const available = manual(product) || product.available > 0;
  const image=product.image||items.find(item=>item.image)?.image;
  const isProcedure=product.kind==="catalog-request-tramites";
  const planLabel=(item:Product)=>storefrontVariantLabel(item,name).replace(/(?:^| · )(?:Completa|Perfil)(?= · |$)/g,"").replace(/^ · /,"");
  return <article className="seller-card ma2-shop-card flex min-w-0 flex-col gap-3">
    <ProductCover image={image} name={name}/>
    <h3 className="ma2-shop-title ma2-card-name">{name}</h3>
    {!isProcedure&&<div className="ma2-card-plan">{options.length > 1 ? <label className="seller-field">
      <select aria-label={`Plan de ${name}`} className="ma2-card-plan-select" value={product.key} onChange={e => setChoice(e.target.value)}>
        {options.map(item => <option key={item.key} value={item.key}>{planLabel(item)}</option>)}
      </select></label> : <span className="ma2-card-plan-label">{planLabel(product)}</span>}</div>}
    {storefrontDeviceLabel(product,name)&&<p className="text-xs text-muted-foreground">{storefrontDeviceLabel(product,name)}</p>}
    <p className="ma2-card-delivery">{serviceDelivery(product)}</p>
    <strong className="ma2-shop-price mt-auto text-primary">{money(product.priceCents)}</strong>
    <button className="ma2-shop-action ma2-card-action rounded-xl bg-primary text-sm font-bold text-primary-foreground" onClick={() => choose(product)}>{manual(product)||!available?"Solicitar":"Comprar"}</button>
  </article>;
}
export function Storefront({embedded=false,onSelect,onPurchase,preview=false}:{embedded?:boolean;onSelect?:(key:string,name:string)=>void;onPurchase?:()=>void;preview?:boolean}={}){
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[filter,setFilter]=useState("all"),[query,setQuery]=useState(""),[selected,setSelected]=useState<Product|null>(null),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[requestId,setRequestId]=useState("");
  const load=()=>{setError("");storefrontLoad().then(setData).catch(()=>setError("No pudimos cargar la tienda. Intenta nuevamente."));};
  useEffect(load,[]);
  const insufficientBalance=()=>{toast.error("Saldo insuficiente para solicitar este servicio.");};
  const products=data?.products.filter(p=>(!preview||(!manual(p)&&p.available>0))&&(filter==="all"||serviceSection(p.name,p.kind)===filter)&&(p.name + " " + platformFamily(p.name)).toLowerCase().includes(query.trim().toLowerCase()))||[];
  const sections = serviceSections
    .map(([id, label]) => ({ id, label, products: products.filter(p => serviceSection(p.name,p.kind) === id) }))
    .filter(section => section.products.length > 0);
  const choose = (p: Product) => {
    if (!data) return;
    if (manual(p) || p.available === 0) {
      setSelected(p); setDone(false); setRequestId(crypto.randomUUID());
      return;
    }
    if (data.balanceCents < p.priceCents) { insufficientBalance(); return; }
    if (onSelect) onSelect(p.key,p.name);
    else location.assign(mainStoreLink("tienda",p.name,p.key));
  };
  const selectedGuide = selected ? requestGuide(selected.name) : null;
  const streamingRequest = selected?.kind==="profile" || selected?.kind==="complete";
  const selectedSection = selected ? serviceSection(selected.name, selected.kind) : "";
  const structuredFields = selectedSection === "sat" || selectedSection === "imss";
  const isLookup = /localizaci[oó]n de rfc|^nss|n[uú]mero de seguridad social/i.test(selected?.name ?? "");
  const requestFields = !structuredFields ? [] : [
    { key:"curp", label:"CURP", max:18, min:18, numeric:false, required:true },
    selectedSection === "sat" ? {key:"rfc",label:"RFC",max:13,min:12,numeric:false,required:!isLookup} : {key:"nss",label:"Número de Seguro Social (NSS)",max:11,min:11,numeric:true,required:!isLookup},
    ...(selectedSection === "sat" && /IDCIF/.test(selectedGuide?.requirements ?? "") && !/sin constancia/i.test(selected?.name ?? "") ? [{key:"idcif",label:"IDCIF de la constancia anterior",max:30,min:1,numeric:false,required:true}] : []),
    ...(selectedSection === "sat" && /código postal/i.test(selectedGuide?.requirements ?? "") ? [{key:"cp",label:"Código postal fiscal",max:5,min:5,numeric:true,required:true}] : []),
  ];
  const canRequest = Boolean(data && selected && data.balanceCents >= selected.priceCents);
  return <div className={embedded?"":"seller-app ma2-unified pb-24"} style={embedded?undefined:appearanceStyle(normalizeAppearance(data?.appearance))} data-season={embedded?undefined:normalizeAppearance(data?.appearance).season}>
    {!embedded&&<header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4"><a href={mainStoreLink()} className="flex items-center gap-2 font-black text-xl"><span className="seller-logo">{normalizeAppearance(data?.appearance).logoImage?<img src={normalizeAppearance(data?.appearance).logoImage} alt="MA²" className="h-full w-full object-contain"/>:"MA²"}</span><span>MA² <small className="block text-[10px] font-semibold text-muted-foreground">TIENDA DIGITAL</small></span></a><div className="flex gap-2"><a className="rounded-xl border px-3 py-2 text-sm font-bold" href={mainStoreLink("cuenta")}>Mi cuenta</a><a className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground" href={mainStoreLink("saldo")}>Mi saldo</a></div></div></header>}
    <div className={embedded?"":"mx-auto max-w-6xl px-4"}>
      <section id={preview?undefined:"productos"} className="scroll-mt-24 space-y-4 py-4">{!preview&&<><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="ma2-shop-title text-2xl">Explora la tienda</h2>{data?.role==="reseller"&&<span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">Precio revendedor</span>}</div><label className="flex items-center gap-2 rounded-xl border bg-card p-3"><Search size={20}/><input className="w-full bg-transparent outline-none" placeholder="Busca Disney, Netflix, Canva…" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="grid grid-cols-3 gap-2 pb-1 sm:grid-cols-4 lg:grid-cols-5">{sectionFilters.map(([k,l])=>{const Icon=sectionIcons[k];return <button key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(k)} className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-center text-xs font-bold shadow-sm transition-colors sm:text-sm ${filter===k?"border-primary bg-primary text-primary-foreground":"border-border bg-card text-foreground"}`}><Icon aria-hidden="true" className="size-6 shrink-0"/><span className="leading-tight">{l}</span></button>;})}</div></>}
      {error?<button onClick={load} className="text-red-700">{error} Reintentar</button>:!data?<p>Consultando productos…</p>:products.length===0?<p className="rounded-xl border bg-card p-5">No hay productos en esta selección.</p>:preview ? <div className="ma2-shop-grid">
        {groupPlatforms(products, p => p.name).slice(0,4).map(group => <PlatformCard key={group.name} {...group} choose={choose}/>)}
      </div> : sections.map(section => <section key={section.id} className="space-y-3 pb-4">
        <h3 className="ma2-shop-title text-lg">{section.label}</h3>
        <div className="ma2-shop-grid">
          {(section.id === "profile" || section.id === "complete"
            ? groupPlatforms(section.products, p => p.name)
            : section.products.map(product => ({ name: product.name, items: [product] }))
          ).map(group => <PlatformCard key={group.name} {...group} choose={choose}/>)}
        </div>
      </section>)}</section>
      {!embedded&&<footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t py-5 text-xs text-muted-foreground"><span className="flex items-center gap-1"><ShieldCheck size={16}/> MA² · Gestión segura de pedidos</span><a href={mainStoreLink("cuenta")}>Iniciar sesión</a></footer>}
    </div>
    {selected&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"><div role="dialog" aria-modal="true" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-card p-5 shadow-xl"><div className="mb-3 flex items-center justify-between"><button type="button" aria-label="Regresar a la tienda" className="rounded-lg p-2 hover:bg-muted" disabled={busy} onClick={()=>setSelected(null)}><ArrowLeft className="size-5"/></button><button type="button" aria-label="Cerrar solicitud" className="rounded-lg p-2 hover:bg-muted" disabled={busy} onClick={()=>setSelected(null)}><X className="size-5"/></button></div><h2 className="ma2-shop-title mb-2">{selected.name}</h2>{done?<p className="py-5">Pedido pagado con tu saldo. Puedes darle seguimiento en Mis compras.</p>:<form className="mt-4 space-y-3" onSubmit={async e=>{e.preventDefault();if(busy)return;if(!canRequest){insufficientBalance();return;}const f=new FormData(e.currentTarget);setBusy(true);try{await storefrontRequest({data:{key:selected.key,name:typeof f.get("name")==="string"?String(f.get("name")):undefined,email:typeof f.get("email")==="string"?String(f.get("email")):undefined,phone:String(f.get("phone")),details:structuredFields ? requestFields.map(field=>({label:field.label,value:String(f.get(field.key)??"").trim().toUpperCase()})).filter(field=>field.value).map(field=>`${field.label}: ${field.value}`).join("\n") : String(f.get("details") ?? ""),requestId}});setDone(true);load();onPurchase?.();}catch(err){const message=err instanceof Error?err.message:"No se pudo pedir";if(/saldo insuficiente/i.test(message)){insufficientBalance();load();}else toast.error(message);}finally{setBusy(false);}}}><p className="text-sm">Solicita este servicio por {money(selected.priceCents)}. El importe se descontará de tu saldo al confirmar.</p>{[...(streamingRequest?[]:[["name","Nombre","text"]]),...(selected.kind==="catalog-request-tramites"||streamingRequest?[]:[["email","Correo para activar el servicio","email"]]),["phone","Teléfono / WhatsApp de contacto","tel"]].map(([k,l,t])=><label key={k} className="block text-sm font-bold">{l}<input name={k} type={t} required className="mt-1 w-full rounded-xl border p-3 font-normal"/></label>)}<p className="text-sm"><strong>Entrega estimada</strong> · {serviceDelivery(selected)}</p>{structuredFields?<fieldset className="space-y-3"><legend className="text-sm font-bold">Datos para el trámite</legend>{requestFields.map(field=><label key={field.key} className="block text-sm font-bold">{field.label}{!field.required&&<span className="font-normal text-muted-foreground"> (si lo conoces)</span>}<input name={field.key} type="text" inputMode={field.numeric?"numeric":"text"} autoComplete="off" autoCapitalize="characters" spellCheck={false} minLength={field.min} maxLength={field.max} required={field.required} pattern={field.numeric?`[0-9]{${field.min},${field.max}}`:undefined} className="mt-1 w-full rounded-xl border bg-card p-3 font-normal uppercase"/></label>)}<p className="text-xs text-muted-foreground">Ingresa únicamente los datos del titular con su autorización. No compartas contraseñas ni códigos de verificación.</p></fieldset>:selectedGuide&&<label className="block text-sm font-bold">Datos para el trámite<span className="block font-normal">{selectedGuide.requirements}</span><textarea name="details" rows={3} required maxLength={600} className="mt-1 w-full rounded-xl border bg-card p-3 font-normal"/><span className="block text-xs font-normal text-muted-foreground">Escribe solo los datos solicitados. Evita contraseñas y códigos de verificación.</span></label>}{!canRequest&&<p role="status" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Saldo insuficiente. Puedes consultar los requisitos, pero necesitas saldo para realizar el pedido.</p>}<button type="submit" disabled={busy||!canRequest} className="ma2-shop-action w-full rounded-xl bg-primary p-3 font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{busy?"Enviando…":canRequest?"Solicitar":"Saldo insuficiente"}</button></form>}</div></div>}
  </div>;
}
