import { ChevronDown, Copy, Gift, History, MessageCircle, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { deliveryDateLabel } from "@/lib/stock/delivery-sort";
import { money, phoneNumber } from "@/lib/workspace/model";

type Unit = { id: string; platform: string; months: number; expires: string | null; gift: boolean; details?: ReactNode };

export function ComboDeliveryCard({ title, client, phone, price, delivered, units, onCopy, onEdit, onHistory }: {
  title: string; client: string; phone: string; price: number; delivered: string;
  units: Unit[]; onCopy: () => void; onEdit: () => void; onHistory: () => void;
}) {
  const summary = [title, client, "Entrega: " + deliveryDateLabel(delivered), "Total: " + money(price),
    ...units.map(unit => [unit.platform, unit.gift ? "🎁 Obsequio" : "", deliveryDateLabel(unit.expires)].filter(Boolean).join(" · ")),
  ].join("\n");
  const action = "h-auto min-h-12 min-w-0 flex-col justify-center gap-1 whitespace-normal rounded-lg px-0.5 py-1.5 text-center text-[11px] leading-tight sm:text-sm";
  return <details className="group/combo min-w-0 rounded-2xl bg-card p-3">
    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 [&::-webkit-details-marker]:hidden">
      <strong className="flex min-w-0 items-center gap-2"><Gift className="size-5 shrink-0 text-primary" /><span className="min-w-0 break-words">{title}</span></strong>
      <strong className="flex items-center gap-1">{money(price)}<ChevronDown className="size-4 shrink-0 group-open/combo:rotate-180" /></strong>
      <span className="text-sm">{[client, units.length + (units.length === 1 ? " servicio" : " servicios")].filter(Boolean).join(" · ")}</span>
      <span className="text-right text-sm text-emerald-700 dark:text-emerald-300">Entregado</span>
      <span className="col-span-2 text-sm text-muted-foreground">Entrega: {deliveryDateLabel(delivered)}</span>
    </summary>
    <div className="mt-3 grid gap-2 border-t pt-3">
      {units.map(unit => <details className="group/unit rounded-xl bg-muted" key={unit.id}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2.5 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 break-words">
            <strong className="block text-sm">{unit.platform}{unit.gift && " 🎁"}</strong>
            <span className="text-xs text-muted-foreground">{[unit.months > 0 && unit.months + (unit.months === 1 ? " mes" : " meses"), unit.gift && "Obsequio"].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm">{deliveryDateLabel(unit.expires) || "Sin fecha"}<ChevronDown className="size-4 group-open/unit:rotate-180" /></span>
        </summary>
        <div className="p-2 pt-0">{unit.details || <p className="p-1 text-xs text-muted-foreground">Consulta el historial de entrega.</p>}</div>
      </details>)}
      <div className="grid grid-cols-4 gap-1" aria-label="Acciones del combo">
        <Button type="button" variant="secondary" className={action} onClick={onCopy}><Copy className="size-4 text-primary" /><span>Copiar credenciales</span></Button>
        {phone ? <Button variant="secondary" className={action} asChild><a href={`https://wa.me/${phoneNumber(phone)}?text=${encodeURIComponent(summary)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4 text-primary" />WhatsApp</a></Button> :
          <Button type="button" variant="secondary" className={action} disabled><MessageCircle className="size-4 text-primary" />WhatsApp</Button>}
        <Button type="button" variant="secondary" className={action} onClick={onEdit}><Pencil className="size-4 text-primary" />Editar</Button>
        <Button type="button" variant="secondary" className={action} onClick={onHistory}><History className="size-4 text-primary" />Historial</Button>
      </div>
    </div>
  </details>;
}
