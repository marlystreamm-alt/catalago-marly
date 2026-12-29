import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { activateCustomerInvitation } from "@/lib/customer/invitation.functions";
import { activationPath, invitationToken } from "@/lib/customer/invitation";
import { mainStoreLink } from "@/lib/catalog/links";

export const Route = createFileRoute("/activar-cuenta")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Activa tu cuenta · MA² Connect" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ActivateCustomer,
});

function ActivateCustomer() {
  const [receipt,setReceipt]=useState("");
  const started = useRef(false);
  const [token, setToken] = useState("");
  const [screen, setScreen] = useState<"loading" | "form" | "missing" | "login">("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      const key = invitationToken(window.location.hash);
      // The key lives in this form only. A link preview or GET never activates an account.
      if (window.location.hash) window.history.replaceState(window.history.state, "", activationPath);
      setToken(key);
      setScreen(key ? "form" : "missing");
    }
    // Opening a second link in the same tab can be a fragment-only navigation.
    // Start with a clean form and never carry over another contact's input.
    const reopen = () => {
      if (window.location.hash) window.location.reload();
    };
    window.addEventListener("hashchange", reopen);
    return () => window.removeEventListener("hashchange", reopen);
  }, []);
  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || pending) return;
    setError("");
    if (!/[a-záéíóúñ]/i.test(password) || !/[0-9]/.test(password)) {
      setError("Incluye letras y números en tu contraseña.");
      return;
    }
    setPending(true);
    try {
      const status = await activateCustomerInvitation({
        data: { token, email: email.trim(), password },
      });
      if (status === "invalid") {
        setError(
          "La invitación no está disponible. Inicia sesión o solicita un enlace nuevo.",
        );
        return;
      }
      if (status === "occupied") {
        setError(
          "Ese correo o esa ficha ya tienen un acceso, o el correo está reservado. Si ya tienes cuenta, inicia sesión. Si necesitas unir tus compras, contacta a MA².",
        );
        return;
      }
      setToken("");
      setEmail("");
      setPassword("");
      setReceipt(status.receipt);
      setScreen("login");
    } catch {
      setError(
        "No pudimos completar el registro. Si ya intentaste varias veces, espera 15 minutos y abre de nuevo tu invitación.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="seller-app ma2-unified min-h-screen px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center gap-2 text-primary font-bold">
          <span className="seller-logo">MA²</span> MA² Connect
        </div>
        <section className="seller-card space-y-4">
          {screen === "loading" ? (
            <p role="status">Abriendo invitación…</p>
          ) : screen === "form" ? (
            <>
              <div className="space-y-2">
                <h1 className="font-bold text-2xl">Activa tu cuenta</h1>
                <p className="text-sm text-muted-foreground">
                  Confirma tu correo antes de consultar tu saldo y tus compras.
                </p>
              </div>
              <form className="space-y-4" onSubmit={activate}>
                <label className="seller-field">Correo personal
                  <Input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/>
                </label>
                <label className="seller-field">Contraseña
                  <Input type="password" autoComplete="new-password" required minLength={10} maxLength={128}
                    value={password} onChange={e=>setPassword(e.target.value)}/>
                  <span className="text-sm">Usa al menos 10 caracteres con letras y números.</span>
                </label>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button type="submit" className="min-h-11 w-full" disabled={pending}>
                  <LockKeyhole className="size-4" />
                  {pending ? "Preparando…" : "Continuar"}
                </Button>
              </form>
            </>
          ) : screen === "login" ? (
            <>
              <CheckCircle className="size-7 text-primary" />
              <h1 className="font-bold text-xl">Confirma desde tu WhatsApp</h1>
              <p>
                Copia este mensaje y respóndelo en el mismo chat de WhatsApp donde recibiste la invitación. Envía solo la solicitud que tú generaste con tu correo. Nunca compartas tu contraseña.
              </p>
              <textarea className="w-full" readOnly aria-label="Respuesta para la tienda" value={receipt} onFocus={e=>e.target.select()}/>
              <Button onClick={async()=>{try{await navigator.clipboard.writeText(receipt);setError("Mensaje copiado.");}catch{setError("Selecciona el mensaje y cópialo.");}}}>Copiar mensaje</Button>
              <p role="status">{error}</p>
              <p>Cuando la tienda confirme tu número recibirás el enlace por correo. Completa el registro en 15 minutos desde la solicitud.
              </p>
            </>
          ) : (
            <>
              <h1 className="font-bold text-xl">Abre tu invitación original</h1>
              <p>
                Vuelve a tocar el enlace completo que recibiste por WhatsApp. Si ya venció, solicita
                uno nuevo a MA².
              </p>
            </>
          )}
          {screen !== "loading" && (
            <a
              className="text-primary block py-2 text-sm text-center font-semibold"
              href={mainStoreLink("cuenta")}
            >
              {screen === "form" ? "Ya tengo cuenta · Iniciar sesión" : "Iniciar sesión"}
            </a>
          )}
        </section>
      </div>
    </main>
  );
}
