import { allowScheduled, selectServiceKey, validateService } from "./connection-policy.mjs";
const runtimeTarget = () => ({
  mode: process.env.MA2_ENV,
  url: process.env.SUPABASE_URL,
  appOrigin: process.env.MA2_APP_ORIGIN,
  testRef: process.env.MA2_TEST_REF,
});
export function getServiceConnection() {
  const target = runtimeTarget();
  const key = selectServiceKey({ mode: target.mode, productionKey: process.env.SUPABASE_SERVICE_ROLE_KEY, testKey: process.env.MA2_TEST_SUPABASE_SERVICE_ROLE_KEY });
  return validateService({ ...target, key });
}
export function scheduledJobsAllowed(context?: string) {
  return allowScheduled({ ...runtimeTarget(), enabled: process.env.MA2_ENABLE_SCHEDULES, context });
}
