import { runPendingReminders } from "../../src/lib/notify/notify.server.ts";
import { opsDB } from "../../src/lib/workspace/operations.server.ts";

export default async () => {
  const [reminders, finance] = await Promise.allSettled([
    runPendingReminders(),
    opsDB().rpc("martgor_finance_generate_period_reports"),
  ]);
  if (finance.status === "rejected" || finance.value.error) {
    console.error("No se pudieron actualizar los cortes automáticos de Martgor");
  }
  if (reminders.status === "rejected") throw reminders.reason;
  return Response.json(reminders.value);
};
export const config = { schedule: "*/15 * * * *" };
