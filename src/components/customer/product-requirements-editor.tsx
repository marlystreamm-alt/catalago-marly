import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestFieldLabels, requestFieldTypes, type ProductRequirements } from "@/lib/customer/product-requirements";

export function ProductRequirementsEditor({ value, onChange }: {
  value: ProductRequirements | null;
  onChange: (value: ProductRequirements | null) => void;
}) {
  return <fieldset className="space-y-3 rounded-xl border p-3">
    <legend className="px-1 text-sm font-semibold">Requisitos del pedido por encargo</legend>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={value !== null} onChange={e => onChange(e.target.checked ? { eta: "", fields: [] } : null)}/>
      Configurar requisitos para este producto
    </label>
    {value && <>
      <label className="seller-field"><span>Tiempo estimado de entrega</span>
        <Input value={value.eta} maxLength={80} placeholder="Ej. 20 a 30 minutos" onChange={e => onChange({ ...value, eta: e.target.value })}/>
      </label>
      {value.fields.map(field => {
        const update = (patch: Partial<typeof field>) =>
          onChange({ ...value, fields: value.fields.map(row => row.id === field.id ? { ...row, ...patch } : row) });
        return <div className="grid gap-2 rounded-lg border p-2 sm:grid-cols-2" key={field.id}>
          <label className="seller-field"><span>Tipo de dato</span>
            <select className="buyer-select" value={field.type} onChange={e => {
              const type = e.target.value as typeof field.type;
              update({ type, label: requestFieldLabels[type] });
            }}>
              {requestFieldTypes.map(type => <option key={type} value={type}>{requestFieldLabels[type]}</option>)}
            </select>
          </label>
          <label className="seller-field"><span>Nombre del campo</span><Input required maxLength={60} value={field.label} onChange={e => update({ label: e.target.value })}/></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={field.required} onChange={e => update({ required: e.target.checked })}/> Obligatorio</label>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...value, fields: value.fields.filter(row => row.id !== field.id) })}>Quitar campo</Button>
        </div>;
      })}
      <Button type="button" size="sm" variant="outline" disabled={value.fields.length >= 10}
        onClick={() => onChange({ ...value, fields: [...value.fields, { id: crypto.randomUUID(), label: "", type: "text", required: true }] })}>Agregar campo</Button>
    </>}
  </fieldset>;
}
