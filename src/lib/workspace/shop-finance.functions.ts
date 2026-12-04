import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { FeatureKey } from "@/lib/menus/types";
import { financeToday, stockExpenseSource, type FinanceSource, type FinanceAccount, type FinanceDebt, type FinanceMove } from "./finance";

const session = z.object({ token: z.string().min(10).max(500) });
const uuid = z.string().uuid();
const amount = z.number().int().min(1).max(100_000_000);
const signedAmount = z.number().int().min(-100_000_000).max(100_000_000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const instant = new Date(value);
  return Number.isFinite(instant.valueOf()) && instant.toISOString().slice(0, 10) === value;
});
const historicDate = date.refine(value => value <= financeToday());

const action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("account"), id: uuid, name: z.string().trim().min(1).max(80), opening: signedAmount }),
  z.object({ kind: z.literal("move"), id: uuid, type: z.enum(["income", "expense", "transfer"]),
    account: uuid, destination: uuid.nullable(), amount, day: historicDate,
    category: z.string().trim().min(1).max(100), note: z.string().max(400), reference: z.string().max(200) }),
  z.object({ kind: z.literal("void"), id: uuid }),
  z.object({ kind: z.literal("cut"), id: uuid, account: uuid, day: historicDate, counted: signedAmount }),
  z.object({ kind: z.literal("debt"), id: uuid, type: z.enum(["receivable", "payable"]),
    name: z.string().trim().min(1).max(150), amount, due: date.nullable(), note: z.string().max(400) }),
  z.object({ kind: z.literal("settle"), id: uuid }),
]);

export type ShopFinanceAction = z.infer<typeof action>;

const operationPermission = {
  account: "finance_accounts",
  move: "finance_moves",
  void: "finance_void",
  cut: "finance_manual_cuts",
  debt: "finance_debts",
  settle: "finance_debts",
} as const satisfies Record<ShopFinanceAction["kind"], FeatureKey>;

type Cut = { id: string; account_id: string; cut_on: string; expected_cents: number; counted_cents: number };
type Debt = FinanceDebt & { settled_at: string | null };
type ShopFinance = { accounts: FinanceAccount[]; moves: FinanceMove[]; cuts: Cut[]; debts: Debt[]; stockExpenses: FinanceSource[] };
type StockPurchase = Parameters<typeof stockExpenseSource>[0];
const tables = {
  accounts: "martgor_shop_finance_accounts",
  moves: "martgor_shop_finance_moves",
  cuts: "martgor_shop_finance_cuts",
  debts: "martgor_shop_finance_debts",
};

async function owner(token: string) {
  const { requireOwnerCtx } = await import("@/lib/menus/menus.server");
  const { business, kind } = await requireOwnerCtx(token);
  if (kind !== "dueno" || business.accessTemp || business.slug === "ma2" || !business.features.finance) {
    throw new Error("Finanzas está disponible para el propietario con acceso vigente.");
  }
  const { opsDB } = await import("./operations.server");
  return { businessId: business.id, stockAllowed: business.features.stock_manager, features: business.features, db: opsDB() };
}

async function list<T>(ctx: Awaited<ReturnType<typeof owner>>, table: string, columns: string) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await ctx.db.from(table).select(columns).eq("business_id", ctx.businessId)
      .order("created_at", { ascending: false }).order("id").range(from, from + 499);
    if (error) throw new Error("No se pudieron consultar las finanzas de la tienda.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

async function snapshot(ctx: Awaited<ReturnType<typeof owner>>): Promise<ShopFinance> {
  const [accounts, moves, cuts, debts, stock] = await Promise.all([
    list<FinanceAccount>(ctx, tables.accounts, "id,name,opening_cents,created_at"),
    list<FinanceMove>(ctx, tables.moves, "id,kind,account_id,to_account_id,amount_cents,occurred_on,category,note,reference,source_key,voided_at,created_at"),
    list<Cut>(ctx, tables.cuts, "id,account_id,cut_on,expected_cents,counted_cents,created_at"),
    list<Debt>(ctx, tables.debts, "id,kind,name,amount_cents,due_on,note,created_at,settled_at"),
    ctx.stockAllowed ? list<StockPurchase>(ctx, "stock_items", "id,platform,parent_stock_id,acquired_on,cost") : [],
  ]);
  const linked = new Set(moves.map(move => move.source_key).filter(Boolean));
  const stockExpenses = stock.map(stockExpenseSource)
    .filter((record): record is FinanceSource => Boolean(record && !linked.has(record.key)));
  return { accounts, moves, cuts, debts, stockExpenses };
}

export const shopFinanceListAccounts = createServerFn({ method: "POST" })
  .validator((input: unknown) => session.parse(input))
  .handler(async ({ data }) => list<FinanceAccount>(await owner(data.token), tables.accounts, "id,name,opening_cents,created_at"));

export const shopFinanceLoad = createServerFn({ method: "POST" })
  .validator((input: unknown) => session.parse(input))
  .handler(async ({ data }) => snapshot(await owner(data.token)));

export const shopStockExpenseReconcile = createServerFn({ method: "POST" })
  .validator((input: unknown) => session.extend({
    stockId: uuid, account: uuid, expected: amount, paidOn: historicDate,
    reference: z.string().trim().min(3).max(200),
  }).parse(input))
  .handler(async ({ data }) => {
    const ctx = await owner(data.token);
    if (!ctx.stockAllowed || !ctx.features.finance_reconcile_stock)
      throw new Error("Esta tienda no tiene autorización para conciliar compras de Stock.");
    const result = await ctx.db.rpc("martgor_reconcile_shop_stock_expense", {
      p_business: ctx.businessId, p_stock: data.stockId, p_account: data.account,
      p_expected: data.expected, p_paid_on: data.paidOn, p_reference: data.reference,
    });
    if (result.error) throw new Error(result.error.code === "P0001"
      ? result.error.message : "No se pudo confirmar el egreso. Actualiza antes de reintentar.");
    return { id: String(result.data) };
  });

export const shopFinanceSave = createServerFn({ method: "POST" })
  .validator((input: unknown) => session.extend({ action }).parse(input))
  .handler(async ({ data }) => {
    const ctx = await owner(data.token);
    const { db, businessId } = ctx;
    const entry = data.action;
    if (!ctx.features[operationPermission[entry.kind]])
      throw new Error("La tienda no tiene autorización para esta operación financiera.");
    const identity = { business_id: businessId, id: entry.id };
    const once = { onConflict: "business_id,id", ignoreDuplicates: true };
    let result;
    switch (entry.kind) {
      case "account":
        result = await db.from(tables.accounts).upsert({ ...identity, name: entry.name, opening_cents: entry.opening }, once);
        break;
      case "move":
        if (entry.type === "transfer" ? !entry.destination || entry.destination === entry.account : entry.destination !== null) {
          throw new Error("Selecciona cuentas distintas para la transferencia.");
        }
        result = await db.from(tables.moves).upsert({
          ...identity, kind: entry.type, account_id: entry.account, to_account_id: entry.destination,
          amount_cents: entry.amount, occurred_on: entry.day, category: entry.category, note: entry.note,
          reference: entry.reference,
        }, once);
        break;
      case "cut": {
        const account = await db.from(tables.accounts).select("id").eq("business_id", businessId).eq("id", entry.account).maybeSingle();
        if (account.error || !account.data) throw new Error("Selecciona una cuenta de tu tienda.");
        result = await db.rpc("martgor_shop_finance_cut", {
          p_business: businessId, p_id: entry.id, p_account: entry.account, p_day: entry.day, p_counted: entry.counted,
        });
        break;
      }
      case "debt":
        result = await db.from(tables.debts).upsert({
          ...identity, kind: entry.type, name: entry.name, amount_cents: entry.amount, due_on: entry.due, note: entry.note,
        }, once);
        break;
      case "void":
        result = await db.from(tables.moves).update({ voided_at: new Date().toISOString() })
          .eq("business_id", businessId).eq("id", entry.id).is("voided_at", null);
        break;
      case "settle":
        result = await db.from(tables.debts).update({ settled_at: new Date().toISOString() })
          .eq("business_id", businessId).eq("id", entry.id).is("settled_at", null);
        break;
    }
    if (result.error) {
      if (result.error.code === "23503") throw new Error("Selecciona únicamente cuentas de tu tienda.");
      if (result.error.code === "23505") throw new Error("Ya existe una cuenta con ese nombre.");
      throw new Error("No se pudo guardar el movimiento financiero.");
    }
    return { ok: true as const };
  });
