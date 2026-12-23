// Optional. Copy to netlify/functions only after approval of usage and scheduling.
export default async function(_request,context){
  if(context?.deploy?.context!=="production"||process.env.MA2_MINUTE_WORKER!=="enabled"||
    process.env.MA2_AUTO_NOTIFICATIONS!=="enabled"||process.env.MA2_PLANNER_REMINDERS!=="enabled")return;
  const {plannerReminders}=await import("../../src/lib/notify/notify.server.ts");
  await plannerReminders();
}
export const config={schedule:"* * * * *"};
