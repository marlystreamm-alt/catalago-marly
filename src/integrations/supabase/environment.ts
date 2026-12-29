import { validatePublic, validateTarget } from "./connection-policy.mjs";

export function getPublicConnection() {
  const result = validatePublic({
    mode: import.meta.env?.VITE_MA2_ENV,
    url: import.meta.env?.VITE_SUPABASE_URL,
    key: import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY,
    appOrigin: import.meta.env?.VITE_MA2_APP_ORIGIN,
    testRef: import.meta.env?.VITE_MA2_TEST_REF,
    browserOrigin: typeof window === "undefined" ? undefined : window.location.origin,
  });
  // SSR must agree with the browser compilation; runtime never overrides it.
  if (typeof window === "undefined") {
    const runtime = validateTarget({
      mode: process.env.MA2_ENV,
      url: process.env.SUPABASE_URL,
      appOrigin: process.env.MA2_APP_ORIGIN,
      testRef: process.env.MA2_TEST_REF,
    });
    if (runtime.mode !== result.mode || runtime.url !== result.url || runtime.appOrigin !== result.appOrigin)
      throw new Error("MA²: destino SSR incompatible con compilacion");
  }
  return result;
}
