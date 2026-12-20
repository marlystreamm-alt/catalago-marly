import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle, LockKeyhole, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StoreSignInFields } from "@/components/customer/store-sign-in";
import { activateCustomerInvitation } from "@/lib/customer/invitation.functions";
import { activationPath, invitationToken } from "@/lib/customer/invitation";
import { mainStoreLink } from "@/lib/catalog/links";
import { validWhatsApp } from "@/lib/workspace/model";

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
  const started = useRef(false);
  const [token, setToken] = useState("");
  const [screen, setScreen] = useState<"loading" | "form" | "missing" | "login">("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [whatsapp, setWhatsApp] = useState("");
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
    if (!validWhatsApp(whatsapp)) {
      setError("Escribe tu WhatsApp con lada.");
      return;
    }
    if (password.length < 10 || !/[0-9]/.test(password) || !/[a-záéíóúñ]/i.test(password)) {
      setError("Usa al menos 10 caracteres con letras y números.");
      return;
    }
    setPending(true);
    try {
      const status = await activateCustomerInvitation({
        data: { token, email: email.trim(), password, whatsapp: whatsapp.trim() },
      });
      if (status === "invalid") {
        setError(
          "Revisa el WhatsApp de tu invitación. Si el enlace venció, se canceló o ya fue usado, inicia sesión o solicita uno nuevo.",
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
      setPassword("");
      setEmail("");
      setWhatsApp("");
      setScreen("login");
      if (status === "ready") window.location.replace(mainStoreLink("compras"));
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
                  Elige tu correo y contraseña para consultar el saldo y las compras de tu ficha.
                </p>
              </div>
              <form className="space-y-4" onSubmit={activate}>
                <label className="seller-field">
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle className="size-4" />
                    WhatsApp donde recibiste el enlace
                  </span>
                  <Input
                    required
                    autoComplete="tel"
                    placeholder="Número con lada"
                    type="tel"
                    maxLength={25}
                    value={whatsapp}
                    onChange={(e) => setWhatsApp(e.target.value)}
                  />
                </label>
                <StoreSignInFields
                  registration
                  username={email}
                  onUsername={setEmail}
                  password={password}
                  onPassword={setPassword}
                  showPassword={show}
                  onTogglePassword={() => setShow(!show)}
                />
                <p className="text-xs text-muted-foreground">
                  Usa al menos 10 caracteres con letras y números. Revisa que tu correo esté bien
                  escrito.
                </p>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button type="submit" className="min-h-11 w-full" disabled={pending}>
                  <LockKeyhole className="size-4" />
                  {pending ? "Activando…" : "Activar mi cuenta"}
                </Button>
              </form>
            </>
          ) : screen === "login" ? (
            <>
              <CheckCircle className="size-7 text-primary" />
              <h1 className="font-bold text-xl">Tu cuenta está activa</h1>
              <p>
                Inicia sesión con el correo y la contraseña que elegiste. Si hay otra cuenta
                abierta, ciérrala primero.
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
              href={mainStoreLink()}
            >
              {screen === "form" ? "Ya tengo cuenta · Iniciar sesión" : "Iniciar sesión"}
            </a>
          )}
        </section>
      </div>
    </main>
  );
}
