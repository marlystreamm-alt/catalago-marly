import type { FormEventHandler, ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";

export function StoreSignInLayout({ promo, children, onSubmit }: {
  promo: ReactNode;
  children: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
}) {
  return (
    <div className="buyer-auth ma2-login-layout">
      <section className="space-y-4 ma2-login-promo">{promo}</section>
      <form className="seller-card ma2-login-card space-y-4" onSubmit={onSubmit}>{children}</form>
    </div>
  );
}

export function StoreSignInFields({ username, onUsername, password, onPassword, showPassword, onTogglePassword, registration = false, owner = false }: {
  username: string;
  onUsername: (value: string) => void;
  password: string;
  onPassword: (value: string) => void;
  showPassword: boolean;
  onTogglePassword: () => void;
  registration?: boolean;
  owner?: boolean;
}) {
  return (
    <>
      <label className="seller-field">
        <span>{owner ? "Usuario o correo" : "Correo"}</span>
        <Input required type={owner ? "text" : "email"} autoComplete="username"
          autoCapitalize="none" autoCorrect="off" maxLength={254} value={username}
          onChange={(event) => onUsername(event.target.value)} />
      </label>
      <label className="seller-field">
        <span>Contraseña</span>
        <div className="relative">
          <Input required className="pr-11" type={showPassword ? "text" : "password"}
            minLength={registration ? 10 : 1} maxLength={owner ? 120 : 128}
            autoComplete={registration ? "new-password" : "current-password"}
            value={password} onChange={(event) => onPassword(event.target.value)} />
          <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-muted-foreground"
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={onTogglePassword}>
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </label>
    </>
  );
}
