import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GalleryDeliveryImages } from "./platform-gallery-dialog";
import { fileToAttachment } from "@/lib/deliveries/read-attachment";
import { createOrderDocument, orderDocumentInfo } from "@/lib/deliveries/order-document.functions";
import type { DeliveryAttachment } from "@/lib/deliveries/types";
import { getSavedCode } from "@/lib/notify/client";
import { copyText } from "@/lib/browser/clipboard";

export function OrderDocumentButton({ id, compact = false }: { id: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" size="sm" variant="outline" aria-label="Documento protegido del pedido" onClick={event => { event.preventDefault(); setOpen(true); }}>📝{!compact && " Documento protegido"}</Button>
    {open && <OrderDocumentDialog id={id} close={() => setOpen(false)} />}
  </>;
}


function OrderDocumentDialog({ id, close }: { id: string; close: () => void }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof orderDocumentInfo>>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [protect, setProtect] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [days, setDays] = useState("7");
  const [views, setViews] = useState("0");
  const [images, setImages] = useState<string[]>([]);
  const [attachment, setAttachment] = useState<DeliveryAttachment | null>(null);
  const [notes, setNotes] = useState("");
  useEffect(() => {
    let active = true;
    void orderDocumentInfo({ data: { code: getSavedCode(), id } })
      .then(result => { if (active) setInfo(result); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [id]);
  async function save() {
    if (!info || busy) return;
    if (protect && (password.length < 4 || password !== confirmation)) {
      return toast.error("Escribe al menos cuatro caracteres y confirma la contraseña.");
    }
    setBusy(true);
    try {
      const result = await createOrderDocument({ data: {
        code: getSavedCode(), id, notes, images, attachment, days: Number(days),
        maxViews: Number(views), password: protect ? password : "",
      } });
      setInfo({ ...info, token: result.token });
      toast.success("Documento protegido creado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo crear el documento"); }
    finally { setBusy(false); }
  }
  const url = info?.token ? `${window.location.origin}/e/${id}?t=${encodeURIComponent(info.token)}` : "";
  return <Dialog open onOpenChange={value => { if (!value && !busy) close(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Documento protegido</DialogTitle></DialogHeader>
      {error ? <p role="alert">{error}</p> : !info ? <p role="status">Cargando pedido…</p> : url ? <>
        <Button asChild><a href={url} target="_blank" rel="noreferrer">Abrir documento</a></Button>
        <Button variant="outline" onClick={async () => { try { await copyText(url); toast.success("Enlace copiado"); } catch { toast.error("No se pudo copiar el enlace"); } }}>Copiar enlace</Button>
      </> : <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void save(); }}>
        <GalleryDeliveryImages platform={info.platform} images={images} onChange={setImages} />
        <Label>Agregar documento desde tu celular (opcional)
          <Input type="file" accept=".pdf,.doc,.docx,image/*" onChange={async e => {
            const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
            setBusy(true);
            try { setAttachment(await fileToAttachment(file)); } catch (e) { toast.error(e instanceof Error ? e.message : "Archivo inválido"); }
            finally { setBusy(false); }
          }} />
        </Label>
        {attachment && <Button type="button" variant="outline" onClick={() => setAttachment(null)}>Quitar {attachment.name}</Button>}
        <Label>Indicaciones (opcional)<Input value={notes} maxLength={2000} onChange={e => setNotes(e.target.value)} /></Label>
        <div className="flex gap-2">{[true,false].map(value => <Button key={String(value)} type="button" aria-pressed={protect === value}
          variant={protect === value ? "default" : "outline"} onClick={() => setProtect(value)}>{value ? "Con contraseña" : "Sin contraseña"}</Button>)}</div>
        {protect && <>
          <Label>Contraseña del documento<Input type="password" required minLength={4} maxLength={200} value={password} onChange={e => setPassword(e.target.value)} /></Label>
          <Label>Confirmar contraseña<Input type="password" required value={confirmation} onChange={e => setConfirmation(e.target.value)} /></Label>
        </>}
        <Label>Vigencia del documento (días)<Input type="number" required min={1} max={3650} value={days} onChange={e => setDays(e.target.value)} /></Label>
        <Label>Límite de accesos (0 para ilimitados)<Input type="number" required min={0} max={1000} value={views} onChange={e => setViews(e.target.value)} /></Label>
        <Button disabled={busy}>Crear documento protegido</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}
