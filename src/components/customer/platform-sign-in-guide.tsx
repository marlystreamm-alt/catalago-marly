import { Monitor, PlayCircle, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { platformFamily } from "@/lib/stock/master-products";

const netflix = {
  source: "https://help.netflix.com/es/node/311830241325668",
  devices: [
    {
      title: "En celular",
      method: "Código de inicio de sesión",
      icon: Smartphone,
      steps: [
        "Abre Netflix y elige Iniciar sesión.",
        "Escribe el correo autorizado para tu cuenta y selecciona Continuar.",
        "Ingresa en la app el código de cuatro dígitos que Netflix envíe al correo asociado. Si solicitas ayuda, muestra solamente la pantalla donde te pide el código, con tus datos ocultos.",
      ],
    },
    {
      title: "En televisión",
      method: "Código QR de Netflix",
      icon: Monitor,
      steps: [
        "Abre Netflix en tu televisor y selecciona Iniciar sesión.",
        "Enfoca con la cámara de tu celular el QR que aparece en la TV.",
        "Abre el enlace de Netflix y completa el inicio de sesión en ese dispositivo.",
      ],
    },
  ],
} as const;

const guides = new Map([["Netflix", netflix]]);

export function PlatformSignInGuide({ service, hasPassword, onAsk }: {
  service: string;
  hasPassword: boolean;
  onAsk: () => void;
}) {
  const platform = platformFamily(service);
  const guide = guides.get(platform);
  if (!guide) return null;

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
        {hasPassword && <p className="flex items-start gap-1.5 text-sm">
          <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          Si autorizaste el acceso por contraseña para la cuenta principal, elige «Obtener ayuda» y «Usar contraseña» en la app.
        </p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onAsk}>Pedir ayuda para entrar</Button>
          <Button asChild size="sm" variant="ghost">
            <a href={guide.source} target="_blank" rel="noopener noreferrer">Ayuda oficial de {platform}</a>
          </Button>
        </div>
      </div>
    </details>
  );
}
