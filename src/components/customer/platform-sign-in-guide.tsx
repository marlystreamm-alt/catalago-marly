import { guidePreview } from "@/lib/guide-preview";
import { Download, Monitor, PlayCircle, QrCode, ShieldCheck, Smartphone, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { platformFamily } from "@/lib/stock/master-products";

type SignInGuide = {
  source?: string;
  devices: readonly {
    title: string;
    method: string;
    icon: LucideIcon;
    steps: readonly string[];
  }[];
};

const netflix: SignInGuide = {
  source: "https://help.netflix.com/es/node/311830241325668",
  devices: [
    {
      title: "En celular",
      method: "Código de inicio de sesión",
      icon: Smartphone,
      steps: [
        "Abre Netflix y elige Iniciar sesión.",
        "Escribe el correo autorizado para tu cuenta y selecciona Continuar.",
        "Ingresa el código de cuatro dígitos que Netflix envía al correo asociado. Si no tienes acceso a ese correo, pide ayuda para entrar desde esta ficha.",
      ],
    },
    {
      title: "En televisión",
      method: "Código QR de Netflix",
      icon: QrCode,
      steps: [
        "Abre Netflix en tu televisor y selecciona Iniciar sesión.",
        "Elige Usar teléfono y escanea con la cámara el QR de la televisión.",
        "Si tu entrega requiere que te den acceso, envía una foto legible del QR o de la pantalla completa al contacto que realizó tu venta. Incluye el código numérico solo si la TV lo muestra y ese contacto lo solicita.",
      ],
    },
  ],
} as const;

const guides: ReadonlyMap<string, SignInGuide> = new Map([
  ["Netflix", netflix],
  ["Spotify", {
    source: "https://support.spotify.com/mx/article/cannot-remember-login/",
    devices: [{
      title: "En la app o en la web", method: "Correo o usuario y contraseña", icon: Smartphone,
      steps: [
        "Abre Spotify y elige Iniciar sesión.",
        "Selecciona la opción de correo o nombre de usuario y escribe los datos que aparecen en tu ficha.",
        "Si la compra viene con un enlace de invitación, ábrelo con la cuenta de Spotify indicada en la entrega.",
      ],
    }],
  }],
  ["Disney+", {
    source: "https://help.disneyplus.com/article/disneyplus-es-mx-log-in",
    devices: [{
      title: "En televisión", method: "Código QR o activación", icon: QrCode,
      steps: [
        "Abre Disney+ en la TV y selecciona Iniciar sesión.",
        "Escanea el QR o abre la dirección que muestra la TV en tu celular e ingresa el código de pantalla.",
        "Completa el inicio de sesión con la cuenta MyDisney de tu entrega y elige el perfil asignado, si corresponde.",
      ],
    }],
  }],
  ["Prime Video", {
    source: "https://www.primevideo.com/help?nodeId=GQDJBTL3CFLLKPBV",
    devices: [{
      title: "En televisión", method: "Registrar el dispositivo", icon: Monitor,
      steps: [
        "Abre Prime Video en tu TV y elige Iniciar sesión.",
        "Sigue la opción que aparezca en tu dispositivo. Puede mostrar un QR o un código de registro.",
        "Completa el registro con la cuenta autorizada de tu ficha y espera a que la TV confirme el acceso.",
      ],
    }],
  }],
  ["HBO Max", {
    source: "https://help.hbomax.com/mx-es/answer/detail/000002551",
    devices: [{
      title: "En televisión", method: "Código o QR en pantalla", icon: QrCode,
      steps: [
        "Abre HBO Max y selecciona Iniciar sesión.",
        "Escanea el QR o usa en tu celular la dirección que muestra la TV e introduce el código.",
        "Completa el acceso con la cuenta indicada en tu ficha y selecciona tu perfil si está asignado.",
      ],
    }],
  }],
  ["Paramount+", {
    source: "https://support.paramountplus.com/s/article/PI-How-can-I-stream-Paramount-on-my-VIDAA-TV?language=es_MX",
    devices: [{
      title: "En televisión", method: "Inicio de sesión o código de activación", icon: Monitor,
      steps: [
        "Abre la aplicación de Paramount+ y selecciona Iniciar sesión.",
        "Usa los datos de tu ficha. Si la TV ofrece activación con código, abre la dirección que aparece en pantalla desde tu celular.",
        "Introduce el código, completa el inicio de sesión y regresa a la aplicación de la TV.",
      ],
    }],
  }],
  ["ViX", {
    source: "https://ayuda.vix.com/hc/es-419/articles/28117233570061--C%C3%B3mo-puedo-iniciar-sesi%C3%B3n-en-ViX",
    devices: [{
      title: "En la app", method: "Correo y contraseña de la cuenta", icon: Smartphone,
      steps: [
        "Abre ViX y selecciona Iniciar sesión.",
        "Usa los datos de ViX que aparecen en tu entrega. Si compraste Disney+ y ViX juntos, usa los accesos asignados a cada servicio.",
        "Si tu dispositivo muestra otra opción, sigue las instrucciones de la pantalla o pide ayuda desde la ficha.",
      ],
    }],
  }],
  ["Crunchyroll", {
    source: "https://help.crunchyroll.com/hc/es/articles/9706698743956--C%C3%B3mo-puedo-activar-mi-dispositivo-a-trav%C3%A9s-del-sitio-web",
    devices: [{
      title: "En televisión o consola", method: "Vincular el dispositivo", icon: Monitor,
      steps: [
        "Abre Crunchyroll y selecciona el inicio de sesión con código si aparece.",
        "Abre la página de activación indicada en la pantalla e inicia sesión con los datos de tu ficha.",
        "Escribe el código de la TV y espera a que la aplicación confirme la vinculación.",
      ],
    }],
  }],
  ["Apple TV+", {
    source: "https://support.apple.com/es-mx/102472",
    devices: [{
      title: "En televisión", method: "Escanear el QR de la app Apple TV", icon: QrCode,
      steps: [
        "Abre la app Apple TV y selecciona Iniciar sesión.",
        "Usa el QR si aparece y completa el acceso con la cuenta de Apple indicada en tu ficha.",
        "Si tu entrega incluye MLS, abre esa sección en la app al terminar.",
      ],
    }],
  }],
  ["Mubi", {
    source: "https://help.mubi.com/article/63-how-do-i-activate-mubi",
    devices: [{
      title: "En televisión", method: "Activar con QR o código", icon: QrCode,
      steps: [
        "Abre MUBI y entra a Configuración para ver las opciones de acceso.",
        "Escanea el QR o visita la página de activación que muestra la app.",
        "Inicia sesión con la cuenta indicada en la ficha y sigue los pasos para vincular la TV.",
      ],
    }],
  }],
  ["Viki", {
    source: "https://support.viki.com/hc/es/articles/200762154--C%C3%B3mo-inicio-sesi%C3%B3n-en-Viki",
    devices: [{
      title: "En televisión", method: "Iniciar sesión y vincular", icon: Monitor,
      steps: [
        "Abre Viki y selecciona Iniciar sesión.",
        "Escanea el QR si aparece. Usa los datos de tu ficha para completar el acceso.",
        "Regresa a la app de la TV cuando termine la vinculación.",
      ],
    }],
  }],
  ["YouTube", {
    source: "https://support.google.com/youtube/answer/3015415?hl=es-419",
    devices: [{
      title: "En televisión", method: "Vincular con el celular", icon: QrCode,
      steps: [
        "Abre YouTube en la TV y elige Iniciar sesión.",
        "Escanea el QR o abre la dirección que aparece en pantalla e introduce el código.",
        "Selecciona la cuenta de Google donde está activo el servicio.",
      ],
    }],
  }],
  ["Claro Video", {
    source: "https://secure.clarovideo.com/fe/sitesplus/sk_telmex/html/esp/faqs.html",
    devices: [{
      title: "En la app de Claro video", method: "Acceso desde la cuenta de tu entrega", icon: Monitor,
      steps: [
        "Abre Claro video en un dispositivo compatible.",
        "Inicia sesión siguiendo los datos o el enlace indicado en tu ficha.",
        "Si tu compra incluye Universal+, busca esa sección en Claro video, según las instrucciones de tu entrega.",
      ],
    }],
  }],
  ["Universal+", {
    source: "https://ayuda.universalplus.com/hc/es/articles/38091068969371--C%C3%B3mo-activar-mi-suscripci%C3%B3n-a-Universal",
    devices: [{
      title: "En la app o en la web", method: "Cuenta de Universal+ o enlace de activación", icon: Smartphone,
      steps: [
        "Si ya tienes una cuenta activada de Universal+, abre la app y elige Inicia sesión con tu cuenta.",
        "Si tu ficha incluye un enlace de activación, ábrelo y sigue los pasos de tu proveedor.",
        "Usa Inicia sesión con tu operador solo si esa es la modalidad indicada en tu entrega.",
      ],
    }],
  }],
  ["Fox One", {
    source: "https://help.fox.com/mexico/s/article/como-funciona-el-inicio-de-sesion",
    devices: [{
      title: "En la app o en la web", method: "Código de un solo uso o enlace", icon: Smartphone,
      steps: [
        "Abre FOX One y selecciona Iniciar sesión.",
        "Ingresa el correo de tu entrega. Sigue la opción de código o enlace que te muestre FOX One.",
        "Si se registró con Google o Apple, usa ese mismo método cuando esté indicado en tu ficha.",
      ],
    }],
  }],
  ["Kocowa", {
    source: "https://help.kocowa.com/hc/en-us/articles/4410920651161-How-to-Watch-KOCOWA-with-LG-Smart-TV",
    devices: [{
      title: "En televisión compatible", method: "Iniciar sesión con tu cuenta", icon: Monitor,
      steps: [
        "Abre KOCOWA+ y selecciona Iniciar sesión.",
        "Ingresa los datos de la cuenta activa que aparecen en tu ficha.",
        "Si la aplicación no ofrece el método de tu entrega, pide ayuda desde esta ficha.",
      ],
    }],
  }],
  ["Canva", {
    source: "https://www.canva.com/es_419/help/join-teams/",
    devices: [{
      title: "En la app o en la web", method: "Invitación al equipo", icon: Smartphone,
      steps: [
        "Abre el enlace de invitación de tu entrega.",
        "Inicia sesión en la cuenta que debe recibir el acceso y acepta unirte al equipo.",
        "En Canva, confirma que está seleccionado el equipo de tu invitación.",
      ],
    }],
  }],
  ["Microsoft 365", {
    source: "https://support.microsoft.com/es-es/accounts-billing/subscriptions/troubleshoot-sharing-a-microsoft-365-subscription",
    devices: [{
      title: "En el navegador", method: "Aceptar la invitación", icon: Monitor,
      steps: [
        "Abre el enlace de invitación de tu ficha.",
        "Inicia sesión con la cuenta de Microsoft que debe recibir la suscripción.",
        "Acepta la invitación y consulta los servicios disponibles desde esa misma cuenta.",
      ],
    }],
  }],
  ["CapCut", {
    source: "https://www.capcut.com/es-es/help/log-in-to-capcut",
    devices: [{
      title: "En la app o en la web", method: "Usar el método de la cuenta entregada", icon: Smartphone,
      steps: [
        "Abre CapCut y selecciona Iniciar sesión.",
        "Utiliza el método indicado en la entrega. Correo, Google y TikTok pueden identificar cuentas distintas.",
        "Si la entrega incluye una invitación a un espacio, ábrela con la cuenta indicada en tu ficha.",
      ],
    }],
  }],
  ["IPTV", {
    devices: [{
      title: "En tu dispositivo", method: "Datos del reproductor de tu ficha", icon: Monitor,
      steps: [
        "Abre el reproductor indicado en tu entrega.",
        "Usa el enlace autorizado o los campos de servidor, usuario y contraseña según lo que incluya tu ficha.",
        "Si falta el nombre del reproductor o el tipo de acceso, pide ayuda desde esta ficha.",
      ],
    }],
  }],
]);

function guideNamesFor(service: string) {
  const family = platformFamily(service);
  // Keep the plus sign in product names such as Disney+ and Paramount+.
  if (/\bmubi\b/i.test(family)) return ["Mubi"];
  if (/\bviki\b/i.test(family)) return ["Viki"];
  if (/\bkocowa\b/i.test(family)) return ["Kocowa"];
  if (/\bcapcut\b/i.test(family)) return ["CapCut"];
  if (/\biptv\b/i.test(family)) return ["IPTV"];
  if (family === "Apple TV + MLS") return ["Apple TV+"];
  if (/\bclaro\b.*\buniversal\b/i.test(family)) return ["Claro Video"];
  return family.split(" + ");
}

const originalGuides: Readonly<Record<string, string>> = {
  "Netflix": "netflix-celular-tv",
  "Spotify": "spotify",
  "Disney+": "disney",
  "Prime Video": "prime",
  "HBO Max": "hbo-max",
  "Paramount+": "paramount",
  "Crunchyroll": "crunchyroll",
  "Universal+": "universal",
  "ViX": "vix",
  "Microsoft 365": "microsoft",
  "Apple TV+": "apple-tv",
  "Claro Video": "claro-universal",
};
export function PlatformSignInGuide({ service, hasPassword, onAsk, ma2 = false }: {
  service: string;
  hasPassword: boolean;
  ma2?: boolean;
  onAsk: () => void;
}) {
  return guideNamesFor(service).map(platform => {
    const guide = guides.get(platform);
    if (!guide) return null;
    const original = ma2 ? originalGuides[platform] : undefined;
    return <SignInGuideCard key={platform} platform={platform} guide={guide} hasPassword={hasPassword}
      original={original} onAsk={onAsk} />;
  });
}

function SignInGuideCard({ platform, guide, hasPassword, original, onAsk }: {
  platform: string;
  guide: SignInGuide;
  original?: string;
  hasPassword: boolean;
  onAsk: () => void;
}) {
  return (
    <details className="seller-disclosure">
      <summary className="bg-secondary text-sm font-semibold text-secondary-foreground">
        <PlayCircle className="size-4 text-primary" aria-hidden="true" /> Guía para entrar a {platform}
      </summary>
      <div className="seller-disclosure-body grid gap-2.5">
        <div className="grid gap-2 sm:grid-cols-2">
          {guide.devices.map(({ title, method, icon: Icon, steps }) => (
            <section className="min-w-0 rounded-lg border bg-card p-2.5" key={title}>
              <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon className="size-4 text-primary" aria-hidden="true" /> {title}
              </h4>
              <p className="mt-1 rounded-md bg-secondary px-2 py-1 text-xs font-semibold text-secondary-foreground">{method}</p>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm">
                {steps.map(step => <li key={step}>{step}</li>)}
              </ol>
            </section>
          ))}
        </div>
        {platform === "Netflix" && hasPassword && <p className="flex items-start gap-1.5 text-sm">
          <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          Si tu ficha incluye una contraseña autorizada, en la app elige «Obtener ayuda» y después «Usar contraseña».
        </p>}
        <div className="flex flex-wrap gap-2">
          {original && <Dialog>
            <DialogTrigger asChild><Button type="button" size="sm" variant="outline">Ampliar guía original</Button></DialogTrigger>
            <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto">
              <DialogHeader><DialogTitle>Guía original de {platform}</DialogTitle></DialogHeader>
              <picture><source type="image/webp" srcSet={guidePreview(`/guias-ma2/${original}.png`)} /><img decoding="async" src={`/guias-ma2/${original}.png`} alt={`Guía de ingreso a ${platform}`} className="block h-auto w-full" /></picture>
            </DialogContent>
          </Dialog>}
          {original && <Button variant="outline" size="sm" asChild>
            <a href={`/guias-ma2/${original}.png`} download={`guia-${original}.png`}><Download className="size-4" /> Descargar PNG original</a>
          </Button>}
          {original && platform === "Netflix" && hasPassword && <Button variant="outline" size="sm" asChild>
            <a href="/guias-ma2/netflix-contrasena.png" download="guia-netflix-contrasena.png"><Download className="size-4" /> Guía con contraseña</a>
          </Button>}
          <Button type="button" size="sm" variant="outline" onClick={onAsk}>Pedir ayuda para entrar</Button>
          {guide.source && <Button asChild size="sm" variant="ghost">
            <a href={guide.source} target="_blank" rel="noopener noreferrer">Ayuda oficial de {platform}</a>
          </Button>}
        </div>
      </div>
    </details>
  );
}
