import { INCIDENT_HELP, reportHelpIncidents } from "./visual-help";
import type { IncidentKey } from "./visual-help";

export const REPORT_CONFIRMATION_VERSION = "customer-report-v1";
export const REPORT_CONFIRMATIONS = {
  readGuide: "Leí la guía y seleccioné la incidencia que corresponde a mi servicio.",
  checkedService: "Verifiqué personalmente la falla y la captura es propia y reciente.",
  understandsWarranty: "Entiendo que un reporte falso o injustificado puede afectar la garantía tras su revisión.",
};
export type ReportConfirmations = Record<keyof typeof REPORT_CONFIRMATIONS, boolean>;
export const emptyReportConfirmations: ReportConfirmations = {
  readGuide: false, checkedService: false, understandsWarranty: false,
};
export type ReportIncident = IncidentKey | "other";

export function reportIncidentOptions(service: string): ReportIncident[] {
  return [...reportHelpIncidents(service), "other"];
}

export function reportIncidentDetails(incident: ReportIncident) {
  return incident === "other"
    ? ["Otra incidencia", "Describe la falla que encontraste."] as const
    : INCIDENT_HELP[incident];
}

export function validFailureDate(value: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return false;
  const timestamp = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(timestamp.getTime()) && timestamp.toISOString().slice(0, 10) === value;
}
