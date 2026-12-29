import { StoreSignInFields, StoreSignInLayout } from "@/components/customer/store-sign-in";
import { BusinessCover } from "@/components/catalog/business-cover";
import { appearanceStyle, normalizeAppearance } from "@/lib/appearance/theme";
import { commercialSignInLoad } from "@/lib/menus/public.functions";
import { customerBusinessPath, publicBusinessPath } from "@/lib/menus/links";
/** Acceso del dueño de un catálogo vendido: /acceso */
import { useEffect, useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { KeyRound, Loader2, Moon, ShoppingBag, Sun } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ownerSignIn } from "@/lib/menus/owner.functions";
import { StoreBusinessPage } from "@/components/sales/store-business-page";
import { saveOwnerToken } from "@/lib/menus/owner-session";

export const Route = createFileRoute("/acceso")({
  validateSearch: (search: Record<string, unknown>) => ({
    tienda: typeof search.tienda === "string" && /^[a-z0-9-]{1,80}$/.test(search.tienda) ? search.tienda : "",
    catalogo: typeof search.catalogo === "string" ? search.catalogo : "",
    usuario: typeof search.usuario === "string" ? search.usuario : "",
  }),
  loaderDeps: ({ search }) => ({ slug: search.tienda }),
  loader: ({ deps: { slug } }) => slug ? commercialSignInLoad({ data: { slug } }) : null,
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `Acceso de propietario · ${loaderData.name}` : "Mi tienda — Acceso para negocios | MA² Connect" },
      {
        name: "description",
        content: loaderData ? "Inicia sesión para administrar tu tienda." : "Accede a la administración de tu catálogo.",
      },
      { property: "og:title", content: loaderData ? `Acceso de propietario · ${loaderData.name}` : "Mi tienda — Acceso para negocios" },
      {
        property: "og:description",
        content: loaderData ? "Inicia sesión para administrar tu tienda." : "Accede a la administración de tu catálogo.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccessPage,
});

function AccessPage() {
  const navigate = useNavigate();
  const { tienda: shopSlug, catalogo: requestedCatalog, usuario: requestedUsername } = Route.useSearch();
  const shop = Route.useLoaderData();
  const appearance = normalizeAppearance(shop?.appearance);
  const [dark, setDark] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!shopSlug) return;
    const root = document.documentElement;
    const previous = root.classList.contains("dark");
    root.classList.toggle("dark", dark);
    return () => { root.classList.toggle("dark", previous); };
  }, [shopSlug, dark]);
  const [username, setUsername] = useState(requestedUsername);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await ownerSignIn({
        data: { username: username.trim().toLowerCase(), password, shopSlug: shopSlug || undefined },
      });
      saveOwnerToken(res.token, shopSlug);
      toast.success("Bienvenido");
      if (shopSlug) window.location.assign(`/mi-catalogo?tienda=${encodeURIComponent(shopSlug)}`);
      else if (requestedCatalog)
        window.location.assign(`/mi-catalogo?catalogo=${encodeURIComponent(requestedCatalog)}`);
      else void navigate({ to: "/mi-catalogo",search:{tienda:"",catalogo:""} });
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo entrar";
      if (shopSlug) setError(message);
      else toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  if (shopSlug && !shop) return <main className="mx-auto max-w-md p-6">
    <h1 className="text-xl font-bold">Tienda no encontrada</h1>
    <Link to="/">Volver al inicio</Link>
  </main>;

  if (shop) {
    const business = { slug: shopSlug, serviceKind: "store" } as const;
    return (
      <main className="buyer-app seller-app ma2-unified" style={appearanceStyle(appearance)} data-season={appearance.season}>
        <header className="buyer-top">
          <div className="flex min-w-0 items-center gap-3">
            <span className="seller-logo">
              {shop.logoUrl ? <img className="h-full w-full object-contain" src={shop.logoUrl} alt="" />
                : <ShoppingBag className="size-5" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="buyer-header-label text-xs text-muted-foreground">BIENVENIDO</p>
              <h1 className="truncate font-bold">{shop.name}</h1>
            </div>
          </div>
          <button type="button" className="seller-icon-button" aria-label={dark ? "Activar modo claro" : "Activar modo oscuro"} onClick={() => setDark(!dark)}>
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </header>
        <StoreSignInLayout onSubmit={submit} promo={<>
          <h2 className="text-3xl font-extrabold">Tu tienda digital</h2>
          <p className="text-muted-foreground">Administra tu negocio desde tu cuenta.</p>
          <BusinessCover appearance={appearance} name={shop.name} />
          <a className="text-sm text-primary underline" href={publicBusinessPath(business)}>Abrir tienda</a>
        </>}>
          <h2 className="text-xl font-bold">Bienvenido de nuevo</h2>
          <p className="text-sm text-muted-foreground">Acceso de propietario y colaboradores</p>
          <StoreSignInFields username={username} onUsername={setUsername} password={password}
            onPassword={setPassword} owner showPassword={showPassword} onTogglePassword={() => setShowPassword(!showPassword)} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button disabled={busy} className="w-full">{busy ? "Procesando…" : "Entrar"}</Button>
          <Button type="button" variant="ghost" className="w-full" aria-expanded={recovery} onClick={() => setRecovery(!recovery)}>
            Olvidé mi contraseña
          </Button>
          {recovery && <p className="text-sm text-muted-foreground">Solicita una clave temporal a la administración de Martgor. Podrás elegir tu nueva contraseña al entrar.</p>}
          <a className="block text-center text-sm text-primary underline" href={customerBusinessPath(business)}>Acceso de clientes</a>
        </StoreSignInLayout>
      </main>
    );
  }

  return (
    <StoreBusinessPage actions={<Button size="sm" variant="ghost" asChild><Link to="/plataforma">Ver planes</Link></Button>}>
      <div className="mx-auto max-w-md px-4 py-6 sm:py-10">
      <form
        onSubmit={submit}
        className="seller-card space-y-4"
      >
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <KeyRound className="size-5 text-primary" aria-hidden="true" /> Acceso a mi negocio
        </h1>
        <div className="space-y-1.5">
          <Label htmlFor="username">Usuario</Label>
          <Input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tu usuario"
            required
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pass">Contraseña</Label>
          <Input
            id="pass"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>
        <Button type="submit" disabled={busy} className="w-full rounded-xl">
          {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
          Entrar
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          ¿Olvidaste tu contraseña? Pídele una nueva a MA² Connect.
        </p>

      </form>
      </div>
    </StoreBusinessPage>
  );
}
