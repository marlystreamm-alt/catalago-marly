import { Archive, Box, Copy, Flag, History, MessageCircle, Moon, Palette, Pencil, Sun, Users } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  APPEARANCE_PALETTES, DEFAULT_MA2_COLORS, appearanceStyle, isAppearanceHex, isAppearancePalette,
  type Appearance, type AppearanceColor,
} from "@/lib/appearance/theme";

const colorsByPalette = {
  ma2: ["#CBF3F7", "#ECE1FA", "#0095A7"],
  rosa: ["#F7D4E4", "#E9C2E5", "#AD438E"],
  celeste: ["#D0EBFA", "#A4C2F1", "#246BB8"],
  salvia: ["#DAEDDE", "#E5DFD4", "#4A8459"],
  miel: ["#EEE9DB", "#DDCBBA", "#8C6B54"],
  lavanda: ["#E8DFF5", "#D6BFEB", "#7D50A7"],
} as const;
const featured = [
  ["ma2", "Turquesa y lavanda"], ["rosa", "Rosa pastel"], ["celeste", "Azul cielo"],
  ["salvia", "Verde salvia"], ["miel", "Beige elegante"], ["lavanda", "Lavanda"],
] as const;
const fields: { key: AppearanceColor; label: string }[] = [
  { key: "background", label: "Fondo principal" },
  { key: "secondary", label: "Color secundario" },
  { key: "primary", label: "Botones principales" },
  { key: "card", label: "Tarjetas y contenedores" },
  { key: "text", label: "Textos" },
  { key: "positive", label: "Indicadores positivos" },
  { key: "warning", label: "Alertas y advertencias" },
];

function ColorField({ label, color, onChange }: { label: string; color: string; onChange: (color: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem_2rem] items-center gap-1.5 border-b py-1.5 last:border-b-0">
      <label htmlFor={id} className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
        <span aria-hidden="true" className="size-4 shrink-0 rounded border" style={{ background: color }} /> {label}
      </label>
      <Input id={id} className="h-8 min-w-0 px-1.5 text-center font-mono text-xs"
        spellCheck={false} maxLength={7} value={draft ?? color} onChange={event => {
          const value = event.target.value;
          setDraft(value);
          if (isAppearanceHex(value)) onChange(value);
        }} onBlur={() => setDraft(null)} />
      <input type="color" aria-label={`Elegir color de ${label}`} title={label} value={color}
        onChange={event => onChange(event.target.value)} className="size-8 rounded border" />
    </div>
  );
}

export function MA2AppearanceColors({ appearance, onChange }: {
  appearance: Appearance;
  onChange: (change: Partial<Appearance>) => void;
}) {
  const [darkPreview, setDarkPreview] = useState(false);
  const palette = appearance.palette ?? "ma2";
  const original = colorsByPalette[palette as keyof typeof colorsByPalette] ||
    [APPEARANCE_PALETTES[palette].background[0], APPEARANCE_PALETTES[palette].background[1],
      APPEARANCE_PALETTES[palette].accent];
  const current = {
    ...DEFAULT_MA2_COLORS, background: original[0], secondary: original[1],
    primary: isAppearanceHex(original[2]) ? original[2] : DEFAULT_MA2_COLORS.primary, ...appearance.colors,
  };
  const setField = (key: AppearanceColor, color: string) => onChange({ colors: { ...current, [key]: color.toUpperCase() } });
  function apply(key: keyof typeof colorsByPalette) {
    const [background, secondary, primary] = colorsByPalette[key];
    onChange({ palette: key, colors: { ...DEFAULT_MA2_COLORS, background, secondary, primary } });
  }
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-lg font-semibold"><Palette className="size-5 text-primary" aria-hidden="true" /> Personalizar apariencia</h3>
      <fieldset className="space-y-2 rounded-xl border p-2.5">
        <legend className="px-1 font-semibold">Paletas prediseñadas</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {featured.map(([key, label]) => (
            <Button key={key} type="button" variant="outline" aria-pressed={palette === key}
              className="h-auto min-w-0 flex-col gap-1 whitespace-normal rounded-xl px-1 py-2 text-center text-xs"
              onClick={() => apply(key)}>
              <span className="flex" aria-hidden="true">{colorsByPalette[key].map(color => (
                <span key={color} className="size-4 rounded-sm sm:size-5" style={{ background: color }} />
              ))}</span>
              {label}
            </Button>
          ))}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer">Más paletas</summary>
          <select aria-label="Más paletas" className="buyer-select mt-2 w-full" value={palette}
            onChange={event => {
              const value = event.target.value;
              if (isAppearancePalette(value)) onChange({ palette: value, colors: undefined });
            }}>
            {Object.entries(APPEARANCE_PALETTES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select>
        </details>
      </fieldset>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-xl border p-2.5">
          <h4 className="mb-1 font-semibold">Colores personalizados</h4>
          {fields.map(({ key, label }) => <ColorField key={key} label={label} color={current[key]}
            onChange={color => setField(key, color)} />)}
        </section>
        <section className="min-w-0 space-y-2 rounded-xl border p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold">Vista previa en tiempo real</h4>
            <Button type="button" variant="outline" size="icon" className="size-8" aria-pressed={darkPreview}
              aria-label="Vista previa en modo oscuro" onClick={() => setDarkPreview(value => !value)}>
              {darkPreview ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
          <div className={darkPreview ? "dark" : ""} data-ma2-preview-theme={darkPreview ? "dark" : "light"}>
            <div className="ma2-palette-preview rounded-xl border p-2.5" style={appearanceStyle({ ...appearance, colors: current })}>
              <p className="mb-2 font-bold">MA² | Mi tienda</p>
              <div className="rounded-xl bg-card p-2.5">
                <div className="mb-2 flex flex-wrap items-start justify-between gap-1 text-sm">
                  <div><strong>Disney+ Premium</strong><span className="block text-xs">Cuenta completa</span></div>
                  <span className="ma2-preview-positive rounded-full px-2 py-0.5 text-xs font-semibold">Disponible</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-center text-xs">
                  <div className="ma2-stock-summary ma2-stock-cost">Costo <strong>$60.00</strong></div>
                  <div className="ma2-stock-summary ma2-stock-price">Precio de venta <strong>$150.00</strong></div>
                  <div className="ma2-stock-summary ma2-stock-profit">Ganancia <strong>$90.00</strong></div>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[.625rem] leading-tight">
                  {[[Copy,"Credenciales"],[MessageCircle,"WhatsApp"],[Pencil,"Editar"],[Users,"Convertir"],
                    [Box,"Asignar"],[History,"Historial"],[Flag,"Reportar"],[Archive,"Dar de baja"]].map(([Icon, label]) => {
                    const Mark = Icon as typeof Copy;
                    return <div key={label as string} className="grid min-w-0 justify-items-center gap-1 rounded-lg border px-0.5 py-1">
                      <Mark className="size-3.5 text-primary" aria-hidden="true" />{label as string}
                    </div>;
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <ColorField label="Color libre" color={current.primary} onChange={color => setField("primary", color)} />
        <Button type="button" variant="outline" onClick={() => apply("ma2")}>Restaurar colores originales</Button>
      </div>
    </section>
  );
}
