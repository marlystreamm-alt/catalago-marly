// Pure policy: no default target, no network access. Shared by browser and server.
const PROD_REF = "dqynxsayqpwhjtfuonyd";
const PROD_HOST = PROD_REF + ".supabase.co";
const PROD_APP_HOSTS = new Set(["martgor.shop", "www.martgor.shop"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
function fail() { throw new Error("MA²: configuracion de conexion ausente o no autorizada"); }
function origin(raw) {
  if (typeof raw !== "string" || !raw || raw !== raw.trim()) fail();
  let parsed; try { parsed = new URL(raw); } catch { fail(); }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) fail();
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && LOOPBACK.has(parsed.hostname))) fail();
  return parsed;
}
/** @param {{mode?:string,url?:string,appOrigin?:string,testRef?:string}} cfg */
export function validateTarget(cfg) {
  const target = origin(cfg.url), app = origin(cfg.appOrigin);
  if (cfg.mode === "production") {
    if (target.hostname !== PROD_HOST || target.port || !PROD_APP_HOSTS.has(app.hostname) || app.port || app.protocol !== "https:") fail();
  } else if (cfg.mode === "test") {
    if (target.hostname === PROD_HOST || PROD_APP_HOSTS.has(app.hostname)) fail();
    if (!LOOPBACK.has(target.hostname)) {
      if (!cfg.testRef || !/^[a-z]{20}$/.test(cfg.testRef) || cfg.testRef === PROD_REF ||
          target.hostname !== cfg.testRef + ".supabase.co" || target.port) fail();
    }
  } else fail();
  return { mode: cfg.mode, url: target.origin, appOrigin: app.origin };
}
/** @param {{mode?:string,url?:string,appOrigin?:string,testRef?:string,key?:string,browserOrigin?:string}} cfg */
export function validatePublic(cfg) {
  const target = validateTarget(cfg);
  if (typeof cfg.key !== "string" || !cfg.key.startsWith("sb_publishable_") || cfg.key.length <= 15) fail();
  if (cfg.browserOrigin !== undefined && cfg.browserOrigin !== target.appOrigin) fail();
  return { ...target, key: cfg.key, callback: target.appOrigin + "/recuperar-acceso" };
}
/** @param {{mode?:string,url?:string,appOrigin?:string,testRef?:string,key?:string}} cfg */
export function validateService(cfg) {
  const target = validateTarget(cfg);
  if (typeof cfg.key !== "string" || !(cfg.key.startsWith("sb_secret_") || /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cfg.key))) fail();
  return { ...target, key: cfg.key };
}
/** @param {{mode?:string,url?:string,appOrigin?:string,testRef?:string,enabled?:string,context?:string}} cfg */
export function allowScheduled(cfg) {
  try { return validateTarget(cfg).mode === "production" &&
    cfg.enabled === "enabled" && cfg.context === "production"; } catch { return false; }
}

/** Test deployments must never inherit the product service credential.
 * @param {{mode?:string,productionKey?:string,testKey?:string}} cfg */
export function selectServiceKey(cfg) {
  if (cfg.mode === "test" && !cfg.productionKey && cfg.testKey) return cfg.testKey;
  if (cfg.mode === "production" && cfg.productionKey && !cfg.testKey) return cfg.productionKey;
  return fail();
}
