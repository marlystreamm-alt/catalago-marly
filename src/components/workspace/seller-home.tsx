import { groupPlatforms } from "@/lib/stock/master-products";
import type { adminDashboard } from "@/lib/stock/dashboard.functions";
import { suggestedPurchaseQuantity } from "@/lib/stock/dashboard-summary";
import { INVENTORY_DOT_CLASSES, inventoryTone } from "@/lib/stock/traffic-light";
import { money } from "@/lib/workspace/model";
import { StockPlatformMark } from "./stock-platform-mark";
import type { NavigationTarget } from "./seller-workspace";

type Summary = Awaited<ReturnType<typeof adminDashboard>>;
type HomeStock = Omit<Summary, "backup" | "pending" | "updatedAt">;

export function SellerHome({
  stock, backupStatus, pending, activeReports, showAmounts = true, onNavigate, onPlatform,
}: {
  stock: HomeStock | null;
  backupStatus?: Summary["backup"];
  pending: number | null;
  activeReports: number | null;
  showAmounts?: boolean;
  onNavigate: (section: NavigationTarget) => void;
  onPlatform: (platform: {key: string; platform: string}) => void;
}) {
  const todaySales = stock?.daily.at(-1);
  const minimum = stock?.minimumPerPlatform ?? 0;
  const lowStock=groupPlatforms(stock?.platforms ?? [],plan=>plan.platform).filter(({items})=>items.some(plan=>plan.available<=minimum)).sort((a,b)=>a.name.localeCompare(b.name,"es"));
  const fresh = backupStatus?.lastAttempt &&
    Date.now() - Date.parse(backupStatus.lastAttempt) <= 36 * 60 * 60 * 1000;
  const backup = backupStatus?.status === "failed" ? { label: "Falló", dot: "bg-red-500" }
    : backupStatus?.status === "completed" && fresh ? { label: "Completo", dot: "bg-emerald-500" }
      : { label: backupStatus?.status === "unavailable" ? "Sin conexión" :
          backupStatus?.status === "completed" ? "Sin confirmación reciente" :
          backupStatus?.status === "recovering" ? "Recuperación en curso" : "Por confirmar", dot: "bg-amber-500" };
  const indicators = ([
    ["orders", "Pedidos pendientes", pending],
    ["expiry", "Renovaciones hoy", stock?.renewToday],
    ["expiry", "Próximos 7 días", stock?.renewUpcoming],
    ["reports", "Garantías e incidencias", activeReports],
    ["reports", "Reposiciones de stock", activeReports === null ? null : stock?.replacements],
  ] as const).filter(([, , value]) => value != null);

  if (!stock && !indicators.length && !backupStatus) return null;
  return <div className="space-y-4">
      {backupStatus && <div className="flex justify-end">
        <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className={`size-2 rounded-full ${backup.dot}`}/>
          Respaldo · {backup.label}
        </span>
      </div>}
      {backupStatus?.status === "failed" && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          Falló el respaldo automático más reciente.
        </p>
      )}
      <div className="seller-grid items-start">
        {stock && <details className="seller-disclosure">
          <summary className="text-sm font-semibold">
            <span className="flex-1">Stock bajo · sugerencias de compra</span>
            <span className="seller-badge">{lowStock.length}</span>
          </summary>
          <div className="seller-disclosure-body">
            {lowStock.length ? lowStock.map(({ name, items }) => {
              const total = items.reduce((count, plan) => count + plan.available, 0);
              return <details className="seller-disclosure" key={name}>
                <summary>
                  <StockPlatformMark name={name} />
                  <span className="min-w-0 flex-1">{name}</span>
                  <span className="text-xs text-muted-foreground">{total ? total + (total === 1 ? " disponible" : " disponibles") : "Agotado"}</span>
                </summary>
                <div className="seller-disclosure-body">
                  {items.map(plan => {
                    const suggested=suggestedPurchaseQuantity(plan.available,minimum);
                    return <button key={plan.key} type="button" onClick={() => onPlatform(plan)}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-muted">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${INVENTORY_DOT_CLASSES[inventoryTone(plan.available)]}`} />
                      <span className="min-w-0 flex-1">{plan.platform}</span>
                      <span className="text-xs text-muted-foreground">{plan.available || "Agotado"}</span>
                      <span className={suggested?"text-xs font-semibold":"text-xs text-muted-foreground"}>
                        {suggested ? `Reponer ${suggested}` : `Mínimo ${minimum}`}
                      </span>
                    </button>;
                  })}
                </div>
              </details>;
            }) : (
              <p className="text-sm text-muted-foreground">No hay servicios en nivel de alerta.</p>
            )}
          </div>
        </details>}
        <section className="seller-card">
          <h2 className="font-bold">Resumen del día</h2>
          {stock && <p className="mt-2 text-sm">Entregas de inventario hoy <b>{todaySales?.count || 0}</b>{showAmounts && <> · {money(todaySales?.total || 0)}</>}</p>}
          {indicators.length > 0 && <h3 className="mt-3 text-sm font-semibold">Pendientes</h3>}
          <div className="mt-3 space-y-3">
            {indicators.map(([s, l, v]) => (
              <button
                key={String(l)}
                onClick={() => onNavigate(s)}
                className="flex w-full justify-between text-sm"
              >
                <span>{l}</span>
                <b>{v}</b>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>;
}
