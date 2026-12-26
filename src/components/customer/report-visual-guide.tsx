import { guidePreview } from "@/lib/guide-preview";
import { useEffect, useState } from "react";
import {
  AlertTriangle, BookOpen, CreditCard, Download, Globe, Image as ImageIcon, ListChecks, LockKeyhole,
  Mail, MailX, Monitor, Play, UserRoundMinus, UserRoundX, ZoomIn,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { appearanceStyle } from "@/lib/appearance/theme";
import { DEFAULT_REPORT_HELP, INCIDENT_HELP, reportHelpIncidents, type IncidentKey, type ReportVisualHelp } from "@/lib/reports/visual-help";
import { reportVisualHelpForCustomer } from "@/lib/reports/visual-help.functions";

const incidentIcons = {
  subscription: CreditCard, credentials: LockKeyhole, missing: UserRoundX, locked: LockKeyhole,
  region: Globe, playback: Play, panel: Monitor, panelCredentials: Monitor,
  inviteMissing: Mail, inviteExpired: MailX, plan: UserRoundMinus,
};

function IncidentFlyer({ cases, showDetails = false }: { cases: IncidentKey[]; showDetails?: boolean }) {
  return (
    <div className="martgor-help-flyer rounded-xl border p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <ImageIcon aria-hidden="true" className="martgor-help-icon size-5 shrink-0" />
        <h3 className="font-bold">Guía de incidencias</h3>
      </div>
      {cases.length ? (
        <ul className={showDetails ? "mt-3 grid gap-2" : "mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"}>
          {cases.map((key) => {
            const Icon = incidentIcons[key];
            const [label, description] = INCIDENT_HELP[key];
            return (
              <li key={key} className="flex min-w-0 items-start gap-2 rounded-lg border bg-card p-2 text-sm">
                <Icon aria-hidden="true" className="martgor-help-icon mt-0.5 size-4 shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium">{label}</p>
                  {showDetails && <p className="mt-1 text-muted-foreground">{description}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm">Describe qué pasó con tu servicio y adjunta una captura propia y reciente.</p>
      )}
    </div>
  );
}

export function ReportVisualGuide({ slug, service, appearance, ma2 = false }: { slug: string; service: string; appearance: unknown; ma2?: boolean }) {
  const [saved, setSaved] = useState<{ slug: string; help: ReportVisualHelp }>();
  const [useDefault, setUseDefault] = useState(false);
  useEffect(() => {
    let active = true;
    void reportVisualHelpForCustomer({ data: { slug } }).then((help) => {
      if (active) setSaved({ slug, help });
    }).catch(() => {
      if (active) setSaved({ slug, help: DEFAULT_REPORT_HELP });
    });
    return () => { active = false; };
  }, [slug]);

  const ready = saved?.slug === slug;
  const help = ready ? saved.help : DEFAULT_REPORT_HELP;
  const cases = reportHelpIncidents(service);
  const originalGuide = "/guias-ma2/guia-de-incidencias.png";
  const currentImage = help.visible
    ? (!useDefault && help.image) || (ma2 ? originalGuide : "") : "";
  const theme = appearanceStyle(appearance);

  return (
    <section aria-label="Ayuda para reportar" className="mt-3 space-y-2">
      {ready && help.visible && (
        <div className={ma2 ? "grid items-center gap-2 rounded-xl bg-secondary p-2.5 min-[370px]:grid-cols-[minmax(0,1fr)_auto]" : ""}>
          {ma2 && <h3 className="col-span-full flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="size-4 text-primary" aria-hidden="true" />Guía de incidencias</h3>}
          {currentImage ? (
            <picture><source type="image/webp" srcSet={guidePreview(currentImage)} /><img loading="lazy" decoding="async" src={currentImage} alt={help.imageAlt} onError={() => setUseDefault(true)}
              className={ma2 ? "mx-auto block max-h-56 w-auto max-w-full rounded-xl border bg-card object-contain" : "block max-h-[32rem] w-full rounded-xl border bg-card object-contain"} /></picture>
          ) : <IncidentFlyer cases={cases} />}
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" type="button" className={ma2 ? "martgor-help-icon h-auto min-h-9 flex-col py-1.5" : "martgor-help-icon"}>
                <ZoomIn aria-hidden="true" className="size-4" /> Ampliar guía
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-xl"
              style={{ ...theme, backgroundImage: "none" }}>
              <DialogHeader>
                <DialogTitle>Guía de incidencias</DialogTitle>
                <DialogDescription>{service || "Ayuda para preparar tu reporte"}</DialogDescription>
              </DialogHeader>
              {currentImage && <picture><source type="image/webp" srcSet={guidePreview(currentImage)} /><img loading="lazy" decoding="async" src={currentImage} alt={help.imageAlt} className="h-auto w-full rounded-xl border" /></picture>}
              {ma2 ? <Button variant="outline" asChild>
                <a href={originalGuide} download="guia-de-incidencias-ma2.png"><Download className="size-4" /> Descargar PNG original</a>
              </Button> : <IncidentFlyer cases={cases} showDetails />}
            </DialogContent>
          </Dialog>
        </div>
      )}
      <details className="rounded-xl border bg-card">
        <summary className="cursor-pointer p-3 text-sm font-semibold">
          <BookOpen aria-hidden="true" className="martgor-help-icon mr-2 inline size-4 align-text-bottom" /> Guía escrita
        </summary>
        <p className="whitespace-pre-wrap px-3 pb-3 text-sm">{help.instructions}</p>
      </details>
      <details className="rounded-xl border bg-card">
        <summary className="cursor-pointer p-3 text-sm font-semibold">
          <ListChecks aria-hidden="true" className="martgor-help-icon mr-2 inline size-4 align-text-bottom" /> Pasos para reportar
        </summary>
        <p className="whitespace-pre-wrap px-3 pb-3 text-sm">{help.steps}</p>
      </details>
      {ma2 ? <details className="martgor-help-warning rounded-xl border bg-card">
        <summary className="cursor-pointer p-3 text-sm font-semibold"><AlertTriangle className="mr-2 inline size-4" aria-hidden="true" /> Aviso importante</summary>
        <p className="whitespace-pre-wrap px-3 pb-3 text-sm">{help.warning}</p>
      </details> : <div className="martgor-help-warning rounded-xl border p-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" /> Aviso sobre garantías
        </h3>
        <p className="mt-1 whitespace-pre-wrap text-sm">{help.warning}</p>
      </div>}
    </section>
  );
}
