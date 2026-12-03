import { useEffect, useState } from "react";
import {
  AlertTriangle, BookOpen, CreditCard, Globe, Image as ImageIcon, ListChecks, LockKeyhole,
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

export function ReportVisualGuide({ slug, service, appearance }: { slug: string; service: string; appearance: unknown }) {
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
  const currentImage = help.visible && help.image && !useDefault ? help.image : "";
  const theme = appearanceStyle(appearance);

  return (
    <section aria-label="Ayuda para reportar" className="mt-3 space-y-2">
      {ready && help.visible && (
        <>
          {currentImage ? (
            <img src={currentImage} alt={help.imageAlt} onError={() => setUseDefault(true)}
              className="block max-h-[32rem] w-full rounded-xl border bg-card object-contain" />
          ) : <IncidentFlyer cases={cases} />}
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" type="button" className="martgor-help-icon">
                <ZoomIn aria-hidden="true" className="size-4" /> Ampliar guía
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-xl"
              style={{ ...theme, backgroundImage: "none" }}>
              <DialogHeader>
                <DialogTitle>Guía de incidencias</DialogTitle>
                <DialogDescription>{service || "Ayuda para preparar tu reporte"}</DialogDescription>
              </DialogHeader>
              {currentImage && <img src={currentImage} alt={help.imageAlt} className="h-auto w-full rounded-xl border" />}
              <IncidentFlyer cases={cases} showDetails />
            </DialogContent>
          </Dialog>
        </>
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
      <div className="martgor-help-warning rounded-xl border p-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" /> Aviso sobre garantías
        </h3>
        <p className="mt-1 whitespace-pre-wrap text-sm">{help.warning}</p>
      </div>
    </section>
  );
}
