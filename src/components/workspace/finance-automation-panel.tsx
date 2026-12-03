import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { financeAutomationLoad, financeAutomationSave } from "@/lib/workspace/finance-automation.functions";
import { money } from "@/lib/workspace/model";
import { exportRows } from "./resource-panel";

const periodNames = { daily: "Diario", weekly: "Semanal", monthly: "Mensual" };
const formatMoney = (value: number) => money(value / 100);

export function FinanceAutomationPanel({ credential, portal }: { credential: string; portal: "main" | "shop" }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof financeAutomationLoad>>>();
  const [enabled, setEnabled] = useState(true);
  const [runAt, setRunAt] = useState("00:30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [all, setAll] = useState(false);
  const [limit, setLimit] = useState(12);

  async function refresh() {
    setError("");
    try {
      const result = await financeAutomationLoad({ data: { credential, portal } });
      setEnabled(result.settings.enabled);
      setRunAt(result.settings.runAt);
      setData(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron consultar los cortes.");
    }
  }

  useEffect(() => { void refresh(); }, [credential, portal]);

  async function save() {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await financeAutomationSave({ data: { credential, portal, settings: { enabled, runAt } } });
      setStatus("Horario guardado.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el horario.");
    } finally {
      setBusy(false);
    }
  }

  const reports = data?.reports ?? [];
  const shown = all ? reports : reports.filter(report => !report.definitive);
  return (
    <section aria-label="Cortes automáticos" className="space-y-3 rounded-2xl border bg-card p-3">
      <h3 className="font-semibold">Cortes automáticos</h3>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {status && <p role="status" className="text-sm">{status}</p>}
      {!data && !error && <p className="text-sm">Consultando cortes…</p>}
      {data && <>
        <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void save(); }}>
          <label className="flex min-h-10 items-center gap-2 text-sm"><Switch checked={enabled} onCheckedChange={setEnabled}/> Activar cortes</label>
          <label className="seller-field"><span>Horario de Monterrey</span>
            <Input type="time" value={runAt} step={900} required onChange={event => setRunAt(event.target.value)} />
          </label>
          <Button size="sm" type="submit" disabled={busy}>Guardar horario</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" type="button" variant="outline" aria-pressed={!all} onClick={() => { setAll(false); setLimit(12); }}>Por revisar</Button>
          <Button size="sm" type="button" variant="outline" aria-pressed={all} onClick={() => { setAll(true); setLimit(12); }}>Historial</Button>
          <Button size="sm" type="button" variant="outline" disabled={!reports.length} onClick={() => exportRows(reports.map(report => ({
            Cuenta: report.account_name, Periodo: periodNames[report.period], Desde: report.starts_on, Hasta: report.ends_on,
            Ingresos: report.income_cents / 100, Egresos: report.expense_cents / 100, "Saldo esperado": report.expected_cents / 100,
            Contado: report.counted_cents === null ? "" : report.counted_cents / 100, "Avisos pendientes": report.unresolved_notices,
            Estado: report.definitive ? "Definitivo" : "Provisional",
          })), "martgor-historial-cortes")}>Descargar CSV</Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => void refresh()}>Actualizar</Button>
        </div>
        {shown.length ? <ul className="divide-y text-sm">
          {shown.slice(0, limit).map(report => (
            <li key={`${report.account_id}:${report.period}:${report.ends_on}`} className="space-y-1 py-2">
              <strong>{periodNames[report.period]} · {report.account_name} · {report.definitive ? "Definitivo" : "Provisional"}</strong>
              <p>{report.starts_on} a {report.ends_on}</p>
              <p>Ingresos {formatMoney(report.income_cents)} · Egresos {formatMoney(report.expense_cents)} · Saldo esperado {formatMoney(report.expected_cents)}</p>
              {report.counted_cents === null ? <p>Falta confirmar el saldo del cierre.</p> : report.counted_cents !== report.expected_cents && <p>Diferencia {formatMoney(report.counted_cents - report.expected_cents)}</p>}
              {report.unresolved_notices > 0 && <p>Avisos bancarios por revisar: {report.unresolved_notices}</p>}
            </li>
          ))}
        </ul> : <p className="text-sm">{all ? "Todavía no hay cortes guardados." : "No hay cortes pendientes de revisión."}</p>}
        {limit < shown.length && <Button size="sm" type="button" variant="ghost" onClick={() => setLimit(limit + 12)}>Mostrar más</Button>}
      </>}
    </section>
  );
}
