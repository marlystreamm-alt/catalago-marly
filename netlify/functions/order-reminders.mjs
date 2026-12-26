import { runPendingReminders, plannerReminders } from "../../src/lib/notify/notify.server.ts";
import { opsDB } from "../../src/lib/workspace/operations.server.ts";

export default async (_request, context) => {
  const [reminders, finance, expiry, agenda] = await Promise.allSettled([
    runPendingReminders(),
    opsDB().rpc("martgor_finance_generate_period_reports"),
    opsDB().rpc("martgor_record_shop_expiry_notices"),
    context?.deploy?.context==="production" && process.env.MA2_MINUTE_WORKER!=="enabled" ? plannerReminders() : Promise.resolve(),
  ]);
  if (agenda.status==="rejected") console.warn("planner_reminders_unconfirmed");
  if (finance.status === "rejected" || finance.value.error) {
    console.error("No se pudieron actualizar los cortes automáticos de Martgor");
  }
  if (expiry.status === "rejected" || expiry.value.error) {
    console.error("No se pudieron registrar los avisos de vencimiento de tiendas");
  }
  if (reminders.status === "rejected") throw reminders.reason;
  return Response.json(reminders.value);
};
export const config = { schedule: "*/15 * * * *" };
