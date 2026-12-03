import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { stockDashboardSummary, DEFAULT_STOCK_MINIMUM, type DashboardStock } from './dashboard-summary';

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
    const rows: DashboardStock[] = [];
    for (let from = 0; ; from += 1000) {
      const result = await db.from('stock_items')
        .select('id,platform,status,parent_stock_id,expires_on,delivered_on,cost,sale_price,renewal_status')
        .is('business_id', null).order('id').range(from, from + 999);
      if (result.error) throw new Error('No se pudo cargar el resumen de stock');
      rows.push(...(result.data ?? []) as DashboardStock[]);
      if ((result.data?.length ?? 0) < 1000) break;
    }
    const { opsDB } = await import('@/lib/workspace/operations.server');
    const ops = opsDB();
    const alertSettings = await ops.from('stock_alert_settings').select('minimum_per_platform').eq('business_key','main').maybeSingle();
    if (alertSettings.error) throw new Error('No se pudo cargar la configuración de alertas de stock');
    const configuredMinimum = Number(alertSettings.data?.minimum_per_platform ?? DEFAULT_STOCK_MINIMUM);
    const minimumPerPlatform = Number.isFinite(configuredMinimum)
      ? Math.max(1, Math.min(999, Math.floor(configuredMinimum)))
      : DEFAULT_STOCK_MINIMUM;
    for (let from = 0; ; from += 1000) {
      const result = await ops.from('ma2_released_stock_sales').select('id,platform,parent_stock_id,expires_on,delivered_on,cost,sale_price').is('business_id',null).order('id').range(from,from+999);
      if (result.error) throw new Error('No se pudo cargar el historial de ventas');
      rows.push(...(result.data ?? []).map(row=>({...row,status:'expired',archived_sale:true})) as DashboardStock[]);
      if ((result.data?.length ?? 0) < 1000) break;
    }
    const orders = await db.from('cyberdocs_orders').select('id', { count: 'exact', head: true })
      .in('status', ['new', 'in_process']);
    if (orders.error) throw new Error('No se pudo cargar el resumen de pedidos');
    const backupResult = await db.from('notification_log').select('created_at,status')
      .eq('channel','martgor_backup').eq('kind','daily_backup').order('created_at',{ascending:false}).limit(1).maybeSingle();
    const backup = backupResult.error ? { status: 'unavailable' as const, lastAttempt: null } :
      backupResult.data ? { status: backupResult.data.status === 'completed' ? 'completed' as const : 'failed' as const,
        lastAttempt: String(backupResult.data.created_at) } : { status: 'unknown' as const, lastAttempt: null };
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Monterrey', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return { ...stockDashboardSummary(rows, today, minimumPerPlatform), pending: orders.count ?? 0, backup, updatedAt: new Date().toISOString() };
  });
