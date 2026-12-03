import { useState, type ReactNode } from "react";
import { CalendarDays, KeyRound, MessageCircle, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { money, phoneNumber, validWhatsApp } from "@/lib/workspace/model";

export function deliveryDateLabel(date: string | null | undefined) {
  return date ? date.slice(0, 10).split("-").reverse().join("/") : "";
}

const noticeKinds = [
  ["upcoming", "Próximo vencimiento"],
  ["expired", "Servicio vencido"],
  ["renewed", "Confirmación de renovación"],
  ["custom", "Mensaje personalizado"],
] as const;
type NoticeKind = typeof noticeKinds[number][0];

function WhatsAppNotice({ phone, client, service, expiry, daysLeft, onMark }: {
  phone: string;
  client?: string;
  service: string;
  expiry?: string | null;
  daysLeft?: number | null;
  onMark?: () => void;
}) {
  const draft = (kind: NoticeKind) => {
    const hello = client ? `Hola, ${client}.` : "Hola.";
    const date = deliveryDateLabel(expiry);
    switch (kind) {
      case "upcoming": return `${hello} Te aviso que tu servicio de ${service} vence ${date ? `el ${date}` : "pronto"}. ¿Te gustaría renovar?`;
      case "expired": return `${hello} Tu servicio de ${service} ya venció${date ? ` el ${date}` : ""}. Si quieres renovar, avísame.`;
      case "renewed": return `${hello} Te confirmo la renovación de tu servicio de ${service}.${date ? ` Tu nueva vigencia es hasta el ${date}.` : ""}`;
      case "custom": return `${hello} Te escribo sobre tu servicio de ${service}.`;
    }
  };
  const initialKind = daysLeft != null && daysLeft < 0 ? "expired" : "upcoming";
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<NoticeKind>(initialKind);
  const [message, setMessage] = useState("");
  if (!validWhatsApp(phone)) return null;
  return <>
    <Button size="icon" type="button" className="delivery-whatsapp" aria-label="WhatsApp" title="WhatsApp"
      onClick={() => { setKind(initialKind); setMessage(draft(initialKind)); setOpen(true); }}><MessageCircle /></Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>Avisar por WhatsApp</DialogTitle><DialogDescription>{client || "Cliente"} · {service}</DialogDescription></DialogHeader>
        <label className="grid gap-1 text-sm">Tipo de aviso
          <select className="buyer-select" value={kind} onChange={event => {
            const next = event.target.value as NoticeKind;
            setKind(next);
            setMessage(draft(next));
          }}>{noticeKinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Mensaje
          <Textarea rows={4} value={message} onChange={event => setMessage(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          {message.trim() ? <Button asChild><a href={`https://wa.me/${phoneNumber(phone)}?text=${encodeURIComponent(message.trim())}`}
            target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a></Button> : <Button disabled>Abrir WhatsApp</Button>}
          {onMark && <Button variant="outline" onClick={() => { onMark(); setOpen(false); }}>Marcar avisado</Button>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

export function DeliveryCard({ platform, serviceType, client, phone = "", amount, expiry, countdown, tone, daysLeft,
  edit, credentials, onMark, validity, footer,
}: {
  platform: string;
  serviceType?: string;
  client?: string;
  phone?: string;
  amount?: number;
  expiry?: string | null;
  countdown: string;
  tone: string;
  daysLeft?: number | null;
  edit?: () => void;
  credentials?: () => void;
  onMark?: () => void;
  validity?: { date: string; setDate: (date: string) => void; busy: boolean;
    renew?: () => void; release?: () => void; close?: () => void };
  footer?: ReactNode;
}) {
  const service = serviceType ? `${platform} · ${serviceType}` : platform;
  return <details className="seller-disclosure delivery-reference-card">
    <summary>
      <span className="delivery-reference-main">
        <strong className="delivery-reference-title" title={service}>{service}</strong>
        <span className="delivery-reference-client">{client || "Sin cliente"}</span>
        <span>{expiry ? `Vence: ${deliveryDateLabel(expiry)}` : "Sin fecha de vencimiento"}</span>
      </span>
      <span className="delivery-reference-meta">
        {amount != null && <strong>{money(amount)}</strong>}
        <span className={`delivery-reference-count ${tone}`}>{countdown}</span>
      </span>
    </summary>
    <div className="seller-disclosure-body delivery-reference-body">
      <div className="delivery-reference-tools">
        {edit && <Button type="button" size="sm" variant="outline" onClick={edit}><Pencil />Editar</Button>}
        {credentials && <Button type="button" size="sm" variant="outline" onClick={credentials}><KeyRound />Credenciales</Button>}
        <WhatsAppNotice phone={phone} client={client} service={service} expiry={expiry} daysLeft={daysLeft} onMark={onMark} />
      </div>
      {validity && <>
        <label className="delivery-reference-date">
          <span>Vigencia verificada</span>
          <span className="relative block">
            {!validity.date && <span aria-hidden="true" className="delivery-date-placeholder">Seleccionar fecha <CalendarDays /></span>}
            <Input type="date" value={validity.date} data-empty={!validity.date}
              onChange={event => validity.setDate(event.target.value)} />
          </span>
        </label>
        <div className="delivery-reference-actions">
          <Button size="sm" className="delivery-renew" disabled={validity.busy || !validity.renew} onClick={validity.renew}>Renovó</Button>
          <Button size="sm" className="delivery-release" disabled={validity.busy || !validity.release || !validity.date} onClick={validity.release}>Liberar</Button>
          <Button size="sm" className="delivery-unsubscribe" disabled={validity.busy || !validity.close} onClick={validity.close}>Sin suscripción</Button>
        </div>
      </>}
      {footer}
    </div>
  </details>;
}
