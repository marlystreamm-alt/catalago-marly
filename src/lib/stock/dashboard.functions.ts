import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

const adminCode = z.string().min(4).max(200);

async function authorizeAdmin(code: string) {
  const { requireAdminCode } = await import('@/lib/notify/notify.server');
  await requireAdminCode(code);
}

export const adminSaveStockMinimum = createServerFn({ method: 'POST' })
  .validator((d: unknown) => z.object({ code: adminCode, minimumPerPlatform: z.number().int().min(1).max(999) }).parse(d))
  .handler(async ({ data }) => {
    await authorizeAdmin(data.code);
    const { opsDB } = await import('@/lib/workspace/operations.server');
    const result = await opsDB().from('stock_alert_settings').upsert({
      business_key: 'main',
      minimum_per_platform: data.minimumPerPlatform,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'business_key' }).select('minimum_per_platform').single();
    if (result.error || !result.data) throw new Error('No se pudo guardar el mínimo de stock');
    return { minimumPerPlatform: Number(result.data.minimum_per_platform) };
  });

export const adminDashboard = createServerFn({ method: 'POST' })
  .validator((d: unknown) => z.object({ code: adminCode }).parse(d))
  .handler(async ({ data }) => {
    await authorizeAdmin(data.code);
    const { admin } = await import('@/lib/notify/notify.server');
    const db = await admin();
    const { loadStockDashboard } = await import("./dashboard.server");
    const stock = await loadStockDashboard(null);
    const orders = await db.from('cyberdocs_orders').select('id', { count: 'exact', head: true })
      .in('status', ['new', 'in_process']);
    if (orders.error) throw new Error('No se pudo cargar el resumen de pedidos');
    const backupResult = await db.from('notification_log').select('created_at,status')
      .eq('channel','martgor_backup').eq('kind','daily_backup').order('created_at',{ascending:false}).limit(1).maybeSingle();
    const backup = backupResult.error ? { status: 'unavailable' as const, lastAttempt: null } :
      backupResult.data ? { status: backupResult.data.status === 'completed' ? 'completed' as const :
          backupResult.data.status === 'recovering' ? 'recovering' as const : 'failed' as const,
        lastAttempt: String(backupResult.data.created_at) } : { status: 'unknown' as const, lastAttempt: null };
    return { ...stock, pending: orders.count ?? 0, backup, updatedAt: new Date().toISOString() };
  });

export const ownerDashboard = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ token: z.string().min(10).max(500) }).parse(input))
  .handler(async ({ data }) => {
    const { requireOwnerCtx } = await import("@/lib/menus/menus.server");
    const { business, kind } = await requireOwnerCtx(data.token);
    if (business.serviceKind !== "store" || business.slug === "ma2") throw new Error("Resumen no disponible.");
    const features = business.features;
    const canReadAmounts = kind === "dueno" && features.finance;
    const { loadStockDashboard, countShopCases } = await import("./dashboard.server");
    const [stock, pending, reports] = await Promise.all([
      features.stock_manager ? loadStockDashboard(business.id, canReadAmounts) : null,
      features.customer_portal && features.customer_requests ? countShopCases(business.id, "requests") : null,
      features.customer_portal && features.customer_support ? countShopCases(business.id, "reports") : null,
    ]);
    return { stock, pending, reports, canReadAmounts };
  });
