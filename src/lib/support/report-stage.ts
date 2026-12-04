export const reportStages = [
  "Pendiente", "En revisión", "Requiere información", "En proceso", "Reemplazado", "Solucionado", "Cerrado",
] as const;
export type ReportStage = typeof reportStages[number];

export function reportStage(report: { status: string; data: Record<string, string> }): ReportStage {
  const stage = report.data.supportStage as ReportStage;
  if (report.status === "resolved") return stage === "Solucionado" || stage === "Reemplazado" ? stage : "Cerrado";
  if (stage && reportStages.includes(stage)) return stage;
  if (report.data.clientOutcome === "Solucionada para el cliente") return "Solucionado";
  if (report.data.replacementDocumentId) return "En proceso";
  return report.status === "in_progress" ? "En revisión" : "Pendiente";
}
