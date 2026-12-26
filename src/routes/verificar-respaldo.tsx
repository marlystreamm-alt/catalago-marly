import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminSessionLogin } from "@/lib/admin-session.functions";
import { verifyBackup, type BackupVerification } from "@/lib/backups/backup-verification.functions";
import { getSavedCode } from "@/lib/notify/client";

export const Route = createFileRoute("/verificar-respaldo")({
  head: () => ({ meta: [{ title: "Verificar respaldo · MA²" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: VerifyBackupPage,
});

const messages = {
  busy: "Ya hay una verificación en curso o el lote se acaba de revisar. Espera un momento.",
  unavailable: "No se encontró el manifiesto en la carpeta autorizada o el receptor no está disponible.",
  invalid: "Pega el enlace del archivo de manifiesto desde Google Drive.",
  unauthorized: "Inicia una sesión vigente de administradora general.",
  failed: "No se pudo verificar la integridad del respaldo.",
} as const;

function VerifyBackupPage() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [manifest, setManifest] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BackupVerification | null>(null);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  useEffect(() => {
    const saved = getSavedCode();
    if (saved.startsWith("ma2s_")) setToken(saved);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    setResult(null);
    try {
      if (!token) {
        const session = await adminSessionLogin({ data: { code: password, actorName: "Administradora" } });
        if (session.mustChangePassword) {
          setMessage("Actualiza tu contraseña en el panel antes de verificar un respaldo.");
          return;
        }
        setToken(session.token);
      } else {
        const outcome = await verifyBackup({ data: { token, manifest } });
        setResult(outcome);
        if (outcome.status === "unauthorized") setToken("");
      }
    } catch {
      setMessage(token ? messages.failed : "No se pudo iniciar la sesión administrativa.");
    } finally {
      setPassword("");
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-10">
      <h1 className="text-2xl font-semibold">Verificar respaldo</h1>
      <form className="space-y-3" onSubmit={submit}>
        {token ? (
          <>
            <Label htmlFor="backup-manifest">Enlace del manifiesto de Drive</Label>
            <Input id="backup-manifest" inputMode="url" autoCapitalize="none" autoCorrect="off"
              value={manifest} maxLength={1024} required disabled={busy}
              onChange={event => { setManifest(event.target.value); setResult(null); }} />
            <p className="text-sm text-muted-foreground">En Drive, copia el enlace del archivo cuyo nombre termina en <code>_mof…enc.json</code>.</p>
          </>
        ) : (
          <>
            <Label htmlFor="backup-password">Contraseña de administradora</Label>
            <Input id="backup-password" type="password" autoComplete="current-password" required
              maxLength={120} disabled={busy} value={password} onChange={event => setPassword(event.target.value)} />
          </>
        )}
        <Button type="submit" disabled={busy} className="min-h-11 w-full sm:w-auto">
          {busy ? "En curso…" : token ? "Verificar respaldo" : "Iniciar sesión"}
        </Button>
      </form>
      {message && <p role="alert">{message}</p>}
      {result && (result.status === "verified" ? (
        <p role="status">Respaldo verificado. {result.parts} partes, {result.tables} tablas y {result.records.toLocaleString("es-MX")} registros.</p>
      ) : <p role="alert">{messages[result.status]}</p>)}
    </main>
  );
}
