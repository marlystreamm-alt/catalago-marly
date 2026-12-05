import { LockKeyhole, RotateCcw, UserRound } from "lucide-react";
import type { ProfileSlot } from "@/lib/stock/profile-occupancy";

const labels = {
  assigned: "Asignado",
  available: "Disponible",
  recovery: "Pendiente de recuperación",
  blocked: "No disponible",
};

export function ProfileOccupancy({ slots }: { slots: ProfileSlot[] }) {
  const assigned = slots.filter(slot => slot === "assigned").length;
  return <span className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label={`${assigned} perfiles asignados de ${slots.length}`}>
    {slots.map((slot, index) => {
      const Icon = slot === "recovery" ? RotateCcw : slot === "blocked" ? LockKeyhole : UserRound;
      return <span key={index} className={`ma2-profile-slot ma2-profile-slot-${slot}`} role="img" aria-label={labels[slot]} title={labels[slot]}>
        <Icon aria-hidden="true" className="size-3.5" />
      </span>;
    })}
    <strong className="ml-0.5 text-sm tabular-nums">{assigned}/{slots.length}</strong>
  </span>;
}
