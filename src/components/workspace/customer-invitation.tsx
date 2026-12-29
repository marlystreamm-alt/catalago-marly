import { useEffect, useState } from "react";
import { MessageCircle, Copy, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSavedCode } from "@/lib/notify/client";
import { copyText } from "@/lib/browser/clipboard";
import { credentialsWhatsAppUrl } from "@/lib/stock/delivery-panel";
import { invitationText, inviteDestination } from "@/lib/customer/invitation";
import { manageCustomerInvitation } from "@/lib/customer/invitation.functions";
import type { OpsRecord } from "@/lib/workspace/model";

export function CustomerInvitation({ client, disabled, legacy = false }: { client: OpsRecord; disabled: boolean; legacy?: boolean }) {
  const phone = inviteDestination(client);
  const id = client.id,
    version = client.version;
  const [receipt,setReceipt]=useState("");
  const [checked,setChecked]=useState(false);
  const [paused,setPaused]=useState(false);
  const [link, setLink] = useState("");
  const [expires, setExpires] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!phone) return;
    let active = true;
    setBusy(true);
    setReceipt("");setChecked(false);
    setLink("");
    setMessage("");
    setError("");
    setExpires("");
    void manageCustomerInvitation({
      data: { code: getSavedCode(), clientId: id, version, action: "status" },
    })
      .then((r) => {
        if (active) {setPaused(Boolean(r.paused));setExpires(r.expiresAt);}
      })
      .catch(() => {
        if (active) setError("No se pudo consultar la invitación. Actualiza la ficha.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [phone, id, version]);
  useEffect(() => {
    if (!expires) return;
    const expiry = setTimeout(
      () => {
        setExpires("");
        setLink("");
        setMessage("La invitación venció. Puedes generar otra.");
      },
      Math.max(0, Date.parse(expires) - Date.now()),
    );
    return () => clearTimeout(expiry);
  }, [expires]);
  if (!phone)
    return (
      <p className="text-sm text-muted-foreground">
        Guarda el WhatsApp del cliente con su lada para poder invitarlo.
      </p>
    );


  const run = async (action: "issue" | "revoke" | "approve") => {
    if (busy || disabled || (action === "issue" && paused)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await manageCustomerInvitation({
        data: { code: getSavedCode(), clientId: id, version, action, receipt:action==="approve"?receipt:undefined },
      });
      setExpires(r.expiresAt);
      setLink("");
      setReceipt("");setChecked(false);
      if(action==="approve"){setMessage("Correo de verificación solicitado.");return;}
      if (action === "revoke") {
        setMessage("Invitación cancelada.");
        return;
      }
      if (!r.link || r.phone !== phone) throw new Error("Actualiza el WhatsApp de la ficha.");
      setLink(r.link);
      setMessage("Invitación preparada. Copia el enlace o abre WhatsApp para enviarlo al titular.");
    } catch {
      setError(
        action === "issue"
          ? "No se pudo preparar el envío. Actualiza la ficha y revisa si ya tiene acceso."
          : action==="approve"?"No se confirmó. Revisa la respuesta y la vigencia. Si ya se usó, solicita otro registro.": "No se pudo cancelar. Actualiza la ficha.",
      );
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await copyText(link);
      setMessage("Enlace copiado. Compártelo solo con el titular.");
      setError("");
    } catch {
      setError("No se pudo copiar. Puedes abrir el borrador de WhatsApp.");
    }
  };
  return (
    <div className="rounded-xl border bg-card p-3 space-y-3">
      <div>
        <h3 className="font-semibold text-sm">{legacy ? "Cambiar a su correo personal" : "Registro con su propio correo"}</h3>
        <p className="text-sm text-muted-foreground mt-1">
          El cliente elige y verifica su propio correo y contraseña. Conserva su saldo y las compras de esta ficha. {legacy && "El acceso anterior solo se sustituye al completar la verificación."} Envía el enlace únicamente al WhatsApp del titular{" "}
          <b className="break-all">+{phone}</b>. No lo reenvíes. Tras recibir la respuesta, comprueba al titular antes de autorizar.
        </p>
      </div>
      {paused && <p role="status">Invitaciones pausadas. Los accesos existentes se conservan.</p>}
      {expires ? (
        <p className="text-sm" role="status">
          Invitación pendiente hasta el{" "}
          {new Date(expires).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}.{" "}
          {link ? "Solo se puede usar una vez." : "Una nueva invitación anula la anterior."}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Enlace de un solo uso, válido por 24 horas. Envía el enlace únicamente al titular. No hace falta un PIN ni dar una contraseña.
        </p>
      )}
      <Button
        className="w-full min-h-11 h-auto whitespace-normal"
        type="button"
        disabled={busy || disabled || paused}
        onClick={() =>
          link
            ? window.location.assign(credentialsWhatsAppUrl(phone, invitationText(link)))
            : void run("issue")
        }
      >
        <MessageCircle className="size-4" />
        {busy
          ? "Un momento…"
          : link
            ? "Abrir WhatsApp"
            : expires
              ? "Renovar invitación personal"
              : "Generar invitación personal"}
      </Button>
      {expires && (
        <div className="flex flex-wrap gap-2">
          {link && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || disabled}
              onClick={() => void copy()}
            >
              <Copy className="size-4" />
              Copiar enlace
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || disabled}
            onClick={() => void run("revoke")}
          >
            <Link2Off className="size-4" />
            Cancelar invitación
          </Button>
        </div>
      )}
      {expires && !paused && <fieldset className="space-y-2" disabled={busy||disabled}>
        <legend>Respuesta desde el WhatsApp registrado</legend>
        <p>Comprueba el número real del remitente en el chat original. Rechaza mensajes reenviados, capturas o números distintos. Si dudas de la identidad, cancela.</p>
        <textarea aria-label="Respuesta MA2" className="w-full" placeholder="Pega el mensaje MA2 del titular" value={receipt} maxLength={400} onChange={e=>{setReceipt(e.target.value);setChecked(false);}}/>
        <label><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> Verifiqué que el titular de +{phone} solicitó este correo.</label>
        <Button type="button" disabled={!checked||!receipt.trim()} onClick={()=>void run("approve")}>Confirmar y enviar correo</Button>
      </fieldset>}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
