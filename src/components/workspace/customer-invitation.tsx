import { useEffect, useState } from "react";
import { MessageCircle, Copy, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSavedCode } from "@/lib/notify/client";
import { copyText } from "@/lib/browser/clipboard";
import { credentialsWhatsAppUrl } from "@/lib/stock/delivery-panel";
import { invitationText, inviteDestination } from "@/lib/customer/invitation";
import { manageCustomerInvitation } from "@/lib/customer/invitation.functions";
import type { OpsRecord } from "@/lib/workspace/model";

export function CustomerInvitation({ client, disabled }: { client: OpsRecord; disabled: boolean }) {
  const phone = inviteDestination(client);
  const id = client.id,
    version = client.version;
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


  const run = async (action: "issue" | "revoke") => {
    if (busy || disabled || (action === "issue" && paused)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await manageCustomerInvitation({
        data: { code: getSavedCode(), clientId: id, version, action },
      });
      setExpires(r.expiresAt);
      setLink("");
      if (action === "revoke") {
        setMessage("Invitación cancelada.");
        return;
      }
      if (!r.link || r.phone !== phone) throw new Error("Actualiza el WhatsApp de la ficha.");
      setLink(r.link);
      // Navigating in this tab works even when Safari blocks popups after an async request.
      window.location.assign(credentialsWhatsAppUrl(phone, invitationText(r.link)));
    } catch {
      setError(
        action === "issue"
          ? "No se pudo preparar el envío. Actualiza la ficha y revisa si ya tiene acceso."
          : "No se pudo cancelar. Actualiza la ficha.",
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
        <h3 className="font-semibold text-sm">Registro con su propio correo</h3>
        <p className="text-sm text-muted-foreground mt-1">
          El cliente elige y verifica su propio correo. Conserva su saldo y las compras de esta ficha. Envía el enlace únicamente al WhatsApp del titular{" "}
          <b className="break-all">+{phone}</b>. No lo reenvíes: da acceso a esta ficha después de verificar el correo.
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
          Enlace de un solo uso, válido por 24 horas. Tú confirmas el envío en WhatsApp.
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
            ? "Volver a abrir WhatsApp"
            : expires
              ? "Renovar y abrir WhatsApp"
              : "Invitar por WhatsApp"}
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
