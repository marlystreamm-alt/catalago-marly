import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ownerDashboard } from "@/lib/stock/dashboard.functions";
import { QuickFinance } from "./quick-finance";
import { SellerHome } from "./seller-home";
import type { NavigationTarget } from "./seller-workspace";

export function OwnerHome({
  token, finance, financeMoves, onNavigate, onPlatform,
}: {
  token: string;
  finance: boolean;
  financeMoves: boolean;
  onNavigate: (section: NavigationTarget) => void;
  onPlatform: (platform: {key: string; platform: string}) => void;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof ownerDashboard>>>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    const load = () => {
      setError("");
      void ownerDashboard({ data: { token } })
        .then(next => { if (current) setData(next); })
        .catch(cause => {
          if (!current) return;
          setData(undefined);
          setError(cause instanceof Error ? cause.message : "No se pudo cargar el resumen.");
        });
    };
    load();
    window.addEventListener("focus", load);
    return () => { current = false; window.removeEventListener("focus", load); };
  }, [token, retry]);

  return <div className="space-y-4">
    {finance && (financeMoves ? <QuickFinance ownerToken={token} openFinance={() => onNavigate("finance")} />
      : <Button size="sm" variant="outline" onClick={() => onNavigate("finance")}>Ver finanzas</Button>)}
    {error && <div className="seller-card space-y-2">
      <p className="text-sm text-destructive" role="alert">{error}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => setRetry(n => n + 1)}>Reintentar</Button>
    </div>}
    {!data && !error && <p className="text-sm text-muted-foreground" role="status">Cargando resumen…</p>}
    {data && <SellerHome stock={data.stock} pending={data.pending} activeReports={data.reports}
      showAmounts={data.canReadAmounts} onNavigate={onNavigate} onPlatform={onPlatform} />}
  </div>;
}
