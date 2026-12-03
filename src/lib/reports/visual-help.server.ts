import { purchaseRecordId } from "@/lib/customer/purchase-identity.server";
import { decryptPayload, encryptPayload } from "@/lib/deliveries/deliveries.server";
import { opsDB } from "@/lib/workspace/operations.server";
import { DEFAULT_REPORT_HELP, type ReportVisualHelp } from "./visual-help";

const channelFor = (scope: string) => `martgor_report_visual_help:${scope}`;

export async function loadReportVisualHelp(scope: string): Promise<ReportVisualHelp> {
  const { data, error } = await opsDB().from("notification_log")
    .select("detail").eq("channel", channelFor(scope)).eq("id", purchaseRecordId("report-help", scope)).maybeSingle();
  if (error) throw new Error("No se pudo cargar la ayuda de reportes.");
  if (!data?.detail) return DEFAULT_REPORT_HELP;
  return { ...DEFAULT_REPORT_HELP, ...await decryptPayload<Partial<ReportVisualHelp>>(data.detail) };
}

export async function saveReportVisualHelp(scope: string, help: ReportVisualHelp) {
  const { error } = await opsDB().from("notification_log").upsert({
    id: purchaseRecordId("report-help", scope),
    channel: channelFor(scope),
    kind: "report_help",
    attempt: 0,
    status: "active",
    detail: await encryptPayload(help),
  });
  if (error) throw new Error("No se pudo guardar la ayuda de reportes.");
  return help;
}
