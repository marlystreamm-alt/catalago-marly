import { credentialsWhatsAppUrl } from "@/lib/stock/delivery-panel";
import { copyText } from "@/lib/browser/clipboard";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { DeliveryDates } from "./delivery-dates";
import { StockPlatformMark } from "./stock-platform-mark";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { defaultNoticeTemplates, noticeKinds, noticeTemplateKey, readNoticeTemplates, renderNoticeTemplate, type NoticeKind } from "@/lib/workspace/notice-templates";
import { noticeTemplatesLoad, noticeTemplateSave } from "@/lib/workspace/notice-templates.functions";
import { getSavedCode } from "@/lib/notify/client";
import { CalendarDays, Copy, Ellipsis, FileLock2, History, KeyRound, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { money, phoneNumber, validWhatsApp } from "@/lib/workspace/model";

export function WhatsAppNotice({ phone, client, service, expiry, daysLeft, onMark, ownerToken, labelled }: {
  ownerToken?: string;
  labelled?: boolean;
  phone: string;
  client?: string;
  service: string;
  expiry?: string | null;
  daysLeft?: number | null;
  onMark?: () => void;
}) {
  const defaultDraft = (kind: NoticeKind) => {
    const hello = client ? `Hola, ${client}.` : "Hola.";
    const date = deliveryDateLabel(expiry);
    switch (kind) {
      case "upcoming": return `${hello} Te aviso que tu servicio de ${service} vence ${date ? `el ${date}` : "pronto"}. ¿Te gustaría renovar?`;
      case "expired": return `${hello} Tu servicio de ${service} ya venció${date ? ` el ${date}` : ""}. Si quieres renovar, avísame.`;
      case "renewed": return `${hello} Te confirmo la renovación de tu servicio de ${service}.${date ? ` Tu nueva vigencia es hasta el ${date}.` : ""}`;
      case "custom": return `${hello} Te escribo sobre tu servicio de ${service}.`;
    }
  };
  const auth = () => ownerToken
    ? { portal: "shop" as const, credential: ownerToken }
    : { portal: "main" as const, credential: getSavedCode() };
  const initialKind = daysLeft != null && daysLeft < 0 ? "expired" : "upcoming";
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<NoticeKind>(initialKind);
  const [message, setMessage] = useState("");
  const [templates, setTemplates] = useState<Record<string, string>>({});
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [template, setTemplate] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const draft = (selected: NoticeKind, saved: Record<string, string>) => saved[selected]
    ? renderNoticeTemplate(saved[selected], { client, service, expiry: deliveryDateLabel(expiry) })
    : defaultDraft(selected);
  if (!validWhatsApp(phone)) return null;
  return <>
    <Button size={labelled ? "sm" : "icon"} type="button" className={labelled ? "delivery-whatsapp delivery-whatsapp-labelled" : "delivery-whatsapp"} aria-label="WhatsApp" title="WhatsApp"
      onClick={async () => {
        let saved = {};
        try { if (!ownerToken) saved = readNoticeTemplates(localStorage.getItem(noticeTemplateKey)); } catch { /* Usar mensajes predeterminados. */ }
        setTemplates(saved);
        setEditingTemplate(false);
        setKind(initialKind);
        setMessage(draft(initialKind, saved));
        setLoading(true);
        setOpen(true);
        try {
          const remote = await noticeTemplatesLoad({ data: auth() });
          const merged = { ...saved, ...remote };
          setTemplates(merged);
          setMessage(draft(initialKind, merged));
        } catch { toast.error("No se pudieron consultar las plantillas compartidas."); }
        finally { setLoading(false); }
      }}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M20.52 3.48A11.88 11.88 0 0 0 12.05 0C5.46 0 .1 5.36.1 11.95c0 2.11.55 4.17 1.6 5.99L0 24l6.2-1.63a11.96 11.96 0 0 0 5.84 1.49h.01c6.59 0 11.95-5.36 11.95-11.95 0-3.19-1.24-6.19-3.48-8.43ZM12.05 21.84a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.68.96.98-3.59-.23-.37a9.91 9.91 0 0 1-1.53-5.3c0-5.45 4.43-9.88 9.88-9.88a9.82 9.82 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.43 9.88-9.89 9.88Zm5.42-7.39c-.3-.15-1.77-.87-2.04-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.18-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.68-.51h-.58c-.2 0-.52.07-.79.37-.28.3-1.05 1.02-1.05 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.21 5.08 4.5.71.31 1.26.49 1.69.63.71.22 1.35.19 1.86.11.57-.09 1.77-.73 2.02-1.42.25-.7.25-1.3.18-1.42-.08-.13-.28-.2-.58-.35Z" />
      </svg>{labelled && "WhatsApp"}</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>Avisar por WhatsApp</DialogTitle><DialogDescription>{client || "Cliente"} · {service}</DialogDescription></DialogHeader>
        <label className="grid gap-1 text-sm">Tipo de aviso
          <select className="buyer-select" disabled={loading || saving} value={kind} onChange={event => {
            const next = event.target.value as NoticeKind;
            setKind(next);
            setEditingTemplate(false);
            setMessage(draft(next, templates));
          }}>{noticeKinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Mensaje
          <Textarea rows={4} readOnly={loading} value={message} onChange={event => setMessage(event.target.value)} />
        </label>
        {editingTemplate ? <div className="grid gap-2">
          <label className="grid gap-1 text-sm">Plantilla para este aviso
            <Textarea rows={4} value={template} maxLength={2000} onChange={event => setTemplate(event.target.value)} />
          </label>
          <p className="text-xs text-muted-foreground">Usa {"{cliente}"}, {"{servicio}"} y {"{vencimiento}"}. La plantilla se comparte con los dispositivos autorizados de la tienda.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={loading || saving || !template.trim()} onClick={async () => {
              setSaving(true);
              try {
                const saved = await noticeTemplateSave({ data: { ...auth(), kind, text: template } });
                const next = { ...templates, [kind]: saved.text };
                setTemplates(next);
                setMessage(draft(kind, next));
                setEditingTemplate(false);
                toast.success("Plantilla guardada para la tienda");
              } catch { toast.error("No se pudo guardar la plantilla para la tienda"); }
              finally { setSaving(false); }
            }}>Guardar plantilla</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditingTemplate(false)}>Cancelar</Button>
          </div>
        </div> : <Button size="sm" type="button" variant="ghost" disabled={loading} onClick={() => {
          setTemplate(templates[kind] || defaultNoticeTemplates[kind]);
          setEditingTemplate(true);
        }}>Editar plantilla</Button>}
        <div className="flex flex-wrap gap-2">
          {!loading && message.trim() ? <Button asChild><a href={`https://wa.me/${phoneNumber(phone)}?text=${encodeURIComponent(message.trim())}`}
            target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a></Button> : <Button disabled>Abrir WhatsApp</Button>}
          {onMark && <Button variant="outline" onClick={() => { onMark(); setOpen(false); }}>Marcar avisado</Button>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

export function DeliveryCard({ platform, serviceType, client, phone = "", amount, expiry, deliveredOn, countdown, tone, daysLeft,
  edit, credentials, stockAccess, providerNotice, onMark, validity, footer, administration, embedded = false,
}: {
  platform: string;
  embedded?: boolean;
  serviceType?: string;
  client?: string;
  phone?: string;
  amount?: number;
  expiry?: string | null;
  deliveredOn?: string | null;
  countdown: string;
  tone: string;
  daysLeft?: number | null;
  edit?: () => void;
  credentials?: () => void;
  stockAccess?: { username: string; password: string; message: string; share: boolean };
  providerNotice?: string;
  onMark?: () => void;
  validity?: { providerDate?: string; releaseBlocked?: string; busy: boolean;
    recover?: () => void; renew?: () => void; release?: () => void; close?: () => void };
  footer?: ReactNode;
  administration?: {
    copy?: () => void;
    document?: () => void;
    history?: () => void;
    cost: number | null;
    provider?: string;
    acquiredOn?: string | null;
    durationMonths?: number;
  };
}) {
  const [showPassword, setShowPassword] = useState(false);
  const whatsappUrl = stockAccess?.share ? credentialsWhatsAppUrl(phone, stockAccess.message) : "";
  const copy = async (value: string) => {
    try { await copyText(value); toast.success("Copiado"); }
    catch { toast.error("No se pudo copiar."); }
  };
  const service = serviceType ? `${platform} · ${serviceType}` : platform;
  const body = <div className={embedded ? "delivery-reference-body" : "seller-disclosure-body delivery-reference-body"}>
      <div className="delivery-reference-tools">
        {edit && <Button type="button" size="sm" variant="outline" onClick={edit}><Pencil />Editar</Button>}
        {credentials && <Button type="button" size="sm" variant="outline" onClick={credentials}><KeyRound />Credenciales</Button>}
        {stockAccess?.share && <Button className="min-h-11" variant="outline" onClick={() => void copy(stockAccess.message)}><Copy />Copiar credenciales</Button>}
        {whatsappUrl && <Button asChild className="min-h-11 delivery-whatsapp delivery-whatsapp-labelled">
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">WhatsApp</a></Button>}
        {!stockAccess && <WhatsAppNotice phone={phone} client={client} service={service} expiry={expiry} daysLeft={daysLeft} onMark={onMark} />}
      </div>
      {stockAccess && <div className="grid gap-1 rounded-lg border p-2 text-sm">
        {phone && <p>WhatsApp del cliente · {phone}</p>}
        {administration?.provider && <p>Proveedor · {administration.provider}</p>}
        {stockAccess.username && <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-all">{stockAccess.username}</span>
          <Button size="sm" className="min-h-11 shrink-0" variant="ghost" onClick={() => void copy(stockAccess.username)}>Copiar usuario</Button>
        </div>}
        {stockAccess.password && <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="min-w-0 break-all">{showPassword ? stockAccess.password : "••••••••"}</span>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" className="min-h-11" variant="ghost" onClick={() => setShowPassword(value => !value)}>{showPassword ? "Ocultar" : "Mostrar"}</Button>
            <Button size="sm" className="min-h-11" variant="ghost" onClick={() => void copy(stockAccess.password)}>Copiar contraseña</Button>
          </div>
        </div>}
      </div>}
      {validity?.providerDate !== undefined ? (
        <dl className="delivery-dates-inline grid grid-cols-3 rounded-lg bg-secondary px-1.5 py-2">
          {([["Entrega", deliveredOn], ["Vence cliente", expiry], ["Vence proveedor", validity.providerDate]] as const).map(([label, date]) => (
            <div key={label} className="min-w-0 text-center">
              <dt className="flex items-center justify-center gap-1"><CalendarDays aria-hidden="true" className="size-3 shrink-0" />{label}</dt>
              <dd className="font-semibold">{deliveryDateLabel(date) || "Sin fecha"}</dd>
            </div>
          ))}
        </dl>
      ) : deliveredOn && <DeliveryDates deliveredOn={deliveredOn} expiresOn={expiry} />}
      {providerNotice && embedded && <p className="text-xs font-medium">Proveedor · {providerNotice}</p>}
      {validity && <>
        <div className={validity.providerDate !== undefined ? "delivery-reference-actions" : "flex gap-2"}>
          {validity.renew && <Button size="sm" className="delivery-renew min-h-11" disabled={validity.busy} onClick={validity.renew}>Renovar</Button>}
          {(validity.release || validity.releaseBlocked) && <Button size="sm" className="delivery-release min-h-11" disabled={validity.busy || !validity.release} onClick={validity.release}>Liberar</Button>}
          {validity.close && <Button size="sm" className="delivery-unsubscribe min-h-11" disabled={validity.busy} onClick={validity.close}>Sin suscripción</Button>}
        </div>
        {validity.recover && <Button size="sm" variant="outline" disabled={validity.busy} onClick={validity.recover}>Cancelar asignación y recuperar cuenta</Button>}
        {stockAccess?.share && onMark && <details>
          <summary className="cursor-pointer text-xs">Aviso de vigencia</summary>
          <WhatsAppNotice phone={phone} client={client} service={service} expiry={expiry} daysLeft={daysLeft} onMark={onMark} labelled />
        </details>}
        {validity.releaseBlocked && <p className="text-xs text-muted-foreground">{validity.releaseBlocked}</p>}
      </>}
      {footer && <div className="delivery-report-action">{footer}</div>}
      {administration && (
        <details className="seller-disclosure">
          <summary className="bg-secondary text-sm font-semibold text-secondary-foreground"><Ellipsis className="size-4" aria-hidden="true" /> Detalles administrativos</summary>
          <div className="seller-disclosure-body grid gap-2">
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div><dt>Proveedor</dt><dd className="break-words font-semibold">{administration.provider || "Sin registrar"}</dd></div>
              <div><dt>Costo registrado</dt><dd className="font-semibold">{administration.cost == null ? "Sin capturar" : money(administration.cost)}</dd></div>
              {administration.acquiredOn && <div><dt>Compra</dt><dd className="font-semibold">{deliveryDateLabel(administration.acquiredOn)}</dd></div>}
              {administration.durationMonths && <div><dt>Duración</dt><dd className="font-semibold">{administration.durationMonths} {administration.durationMonths === 1 ? "mes" : "meses"}</dd></div>}
              {amount != null && <div><dt>Importe de la venta</dt><dd className="font-semibold">{money(amount)}</dd></div>}
            </dl>
            <div className="delivery-sheet-actions">
              {administration.copy && <Button type="button" size="sm" variant="outline" onClick={administration.copy}><Copy />Copiar ficha</Button>}
              {administration.document && <Button type="button" size="sm" variant="outline" onClick={administration.document}><FileLock2 />Documento protegido</Button>}
              {administration.history && <Button type="button" size="sm" variant="outline" onClick={administration.history}><History />Historial</Button>}
            </div>
          </div>
        </details>
      )}
  </div>;
  if (embedded) return body;
  return <details className="seller-disclosure delivery-reference-card" onToggle={event => { if (!event.currentTarget.open) setShowPassword(false); }}>
    <summary>
      <span className="flex min-w-0 items-center gap-2">
        {administration && <StockPlatformMark name={platform} />}
        <span className="delivery-reference-main">
          <strong className="delivery-reference-title" title={service}>{service}</strong>
          <span className="delivery-reference-client">{client || "Sin cliente"}</span>
          {providerNotice && <span className="text-xs font-medium">Proveedor · {providerNotice}</span>}
          <span className={deliveredOn ? "delivery-summary-expiry" : undefined}>
            {expiry ? `Vence: ${deliveryDateLabel(expiry)}` : "Sin fecha de vencimiento"}
          </span>
        </span>
      </span>
      <span className="delivery-reference-meta">
        {amount != null && <strong>{money(amount)}</strong>}
        <span className={`delivery-reference-count ${tone}`}>{countdown}</span>
      </span>
    </summary>
    {body}
  </details>;
}
