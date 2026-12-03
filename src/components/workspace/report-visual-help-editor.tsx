import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { prepareGalleryImage } from "@/lib/gallery/image";
import { getSavedCode } from "@/lib/notify/client";
import { reportVisualHelpEditorLoad, reportVisualHelpEditorSave } from "@/lib/reports/visual-help.functions";
import type { ReportVisualHelp } from "@/lib/reports/visual-help";

const editableFields = [
  ["instructions", "Guía escrita", 2000],
  ["steps", "Pasos para reportar", 3000],
  ["warning", "Advertencia sobre garantías", 3000],
] as const;

export function ReportVisualHelpEditor({ ownerToken }: { ownerToken?: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<ReportVisualHelp | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError("");
    void reportVisualHelpEditorLoad({ data: ownerToken ? { ownerToken } : { code: getSavedCode() } })
      .then((help) => { if (active) setValue(help); })
      .catch((failure) => { if (active) setError(failure instanceof Error ? failure.message : "Error al cargar la ayuda."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, ownerToken, retry]);

  return (
    <details className="seller-card" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Ayuda visual de reportes</summary>
      {loading && <p className="mt-3 text-sm" role="status">Cargando ayuda…</p>}
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
      {!loading && error && !value && (
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setRetry(retry + 1)}>Reintentar</Button>
      )}
      {value && !loading && (
        <form className="mt-3 space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            const auth = ownerToken ? { ownerToken } : { code: getSavedCode() };
            setValue(await reportVisualHelpEditorSave({ data: { auth, help: value } }));
            toast.success("Ayuda de reportes guardada");
          } catch (failure) {
            setError(failure instanceof Error ? failure.message : "No se pudo guardar la ayuda.");
          } finally { setSaving(false); }
        }}>
          <fieldset className="space-y-3" disabled={saving}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={value.visible} onChange={(event) =>
                setValue({ ...value, visible: event.currentTarget.checked })} />
              Mostrar flyer debajo del servicio
            </label>
            <p className="text-sm text-muted-foreground">Puedes conservar la guía de Martgor o cargar un flyer propio, sin datos de clientes.</p>
            {value.image && <img src={value.image} alt={value.imageAlt} className="max-h-64 w-auto rounded-lg border object-contain" />}
            <div className="flex flex-wrap items-end gap-2">
              <label className="seller-field grow">
                <span>Sustituir flyer (JPG, PNG o WebP)</span>
                <Input type="file" accept="image/jpeg,image/png,image/webp" onChange={async (event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (!file) return;
                  setSaving(true);
                  setError("");
                  try {
                    const { image } = await prepareGalleryImage(file);
                    setValue((current) => current && { ...current, image });
                  } catch (failure) {
                    setError(failure instanceof Error ? failure.message : "No se pudo preparar el flyer.");
                  } finally { setSaving(false); }
                }} />
              </label>
              {value.image && <Button type="button" size="sm" variant="outline"
                onClick={() => setValue({ ...value, image: "" })}>Restaurar guía de Martgor</Button>}
            </div>
            {value.image && <label className="seller-field">
              <span>Descripción de la imagen para lectores de pantalla</span>
              <Input required maxLength={200} value={value.imageAlt} onChange={(event) =>
                setValue({ ...value, imageAlt: event.currentTarget.value })} />
            </label>}
            {editableFields.map(([key, label, limit]) => (
              <label className="seller-field" key={key}>
                <span>{label}</span>
                <Textarea required maxLength={limit} rows={4} value={value[key]}
                  onChange={(event) => setValue({ ...value, [key]: event.currentTarget.value })} />
              </label>
            ))}
            <Button size="sm">Guardar ayuda de reportes</Button>
          </fieldset>
        </form>
      )}
    </details>
  );
}
