import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {financeToday,canIncludePrevious} from "./finance";
const auth=z.object({code:z.string().min(4).max(200)}),id=z.string().uuid(),cents=z.number().int().min(1).max(100000000),date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v&&v<=financeToday());
async function admin(code:string){await (await import("@/lib/notify/notify.server")).requireAdminCode(code);return (await import("./operations.server")).opsDB();}
const snapshot=async()=> (await import("./finance.server")).financeSnapshot();
export const financeLoad=createServerFn({method:"POST"}).validator((v:unknown)=>auth.parse(v)).handler(async({data})=>{await admin(data.code);return snapshot();});
export const financeRenewalPaymentsLoad = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.parse(input))
  .handler(async ({ data }): Promise<{ id: string; amount_cents: number; occurred_on: string; reference: string }[]> => {
    const db = await admin(data.code);
    const result = await db.from("ma2_finance_moves").select("id,amount_cents,occurred_on,reference")
      .eq("kind", "income").is("voided_at", null).is("sale_payment_for", null).is("source_key", null)
      .neq("reference", "").order("occurred_on", { ascending: false }).limit(100);
    if (result.error) throw new Error("No se pudieron consultar los ingresos.");
    return (result.data ?? []).filter((move: { reference: string }) => move.reference.trim().length >= 3);
  });
export const financeStockSalesLoad = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.parse(input))
  .handler(async ({ data }) => {
    await admin(data.code);
    return (await import("./finance.server")).stockSalesForPayment();
  });

export const financeStockSaleReview = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.extend({
    saleId: id,
    review: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("payment"), moveId: id }),
      z.object({ kind: z.literal("credit"), confirmed: z.boolean() }),
    ]),
  }).parse(input))
  .handler(async ({ data }) => {
    const db = await admin(data.code);
    const [sale] = await (await import("./finance.server")).stockSalesForPayment(data.saleId);
    if (!sale) throw new Error("El folio ya no está disponible para registrar crédito o cobros.");
    const result = await db.rpc("ma2_review_stock_sale_payment", {
      p_sale: sale.id, p_stock: sale.stockId, p_price: sale.amount, p_day: sale.day,
      p_move: data.review.kind === "payment" ? data.review.moveId : null,
      p_credit: data.review.kind === "credit" ? data.review.confirmed : null,
    });
    if (result.error) throw new Error(result.error.code === "P0001"
      ? result.error.message : "No se pudo vincular la evidencia. Actualiza y vuelve a revisar la venta.");
    return snapshot();
  });
export const financeLinkStockPurchase = createServerFn({ method: "POST" })
  .validator((input: unknown) => auth.extend({ stockId: id, moveId: id }).parse(input))
  .handler(async ({ data }) => {
    const db = await admin(data.code);
    const result = await db.rpc("ma2_link_stock_purchase_expense", {
      p_stock: data.stockId, p_move: data.moveId,
    });
    if (result.error) throw new Error(result.error.message);
    return snapshot();
  });

export const financeListAccounts = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.parse(value))
  .handler(async ({ data }): Promise<{ id: string; name: string }[]> => {
    const db = await admin(data.code);
    const result = await db.from("ma2_finance_accounts").select("id,name").order("name");
    if (result.error) throw Error("No se pudieron cargar las cuentas.");
    return result.data ?? [];
  });

export const financeAddAccount=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({name:z.string().trim().min(1).max(80),opening:z.number().int().min(-100000000).max(100000000)}).parse(v)).handler(async({data})=>{const db=await admin(data.code);const r=await db.from("ma2_finance_accounts").insert({name:data.name,opening_cents:data.opening});if(r.error)throw Error("No se pudo guardar la cuenta (revisa si ya existe)");return snapshot();});
const moveFields = auth.extend({
  requestId: id,
  kind: z.enum(["income", "expense", "transfer"]),
  account: id,
  amount: cents,
  category: z.string().trim().min(1).max(100),
});
const fullMove = moveFields.extend({
  toAccount: id.nullable(),
  date,
  note: z.string().max(400),
  reference: z.string().max(200),
});

async function recordFinanceMove(data: z.infer<typeof fullMove>) {
  const db = await admin(data.code);
  if (data.kind === "transfer" ? !data.toAccount || data.account === data.toAccount : data.toAccount !== null)
    throw Error("Selecciona cuentas distintas");
  const result = await db.from("ma2_finance_moves").insert({
    id: data.requestId,
    kind: data.kind,
    account_id: data.account,
    to_account_id: data.toAccount,
    amount_cents: data.amount,
    occurred_on: data.date,
    category: data.category,
    note: data.note,
    reference: data.reference,
  });
  if (result.error && result.error.code !== "23505") throw Error("No se pudo guardar el movimiento");
}

export const financeAddMove = createServerFn({ method: "POST" })
  .validator((value: unknown) => fullMove.extend({ date: date.optional() }).parse(value))
  .handler(async ({ data }) => {
    await recordFinanceMove({ ...data, date: data.date ?? financeToday() });
    return snapshot();
  });

const quickMove = moveFields.extend({ kind: z.enum(["income", "expense"]) });
export const financeQuickMove = createServerFn({ method: "POST" })
  .validator((value: unknown) => quickMove.parse(value))
  .handler(async ({ data }) => {
    await recordFinanceMove({ ...data, toAccount: null, date: financeToday(), note: "", reference: "" });
    return { saved: true };
  });
export const financeReconcile=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({sourceKey:z.string().max(180),account:id,date,includePrevious:z.boolean().optional(),confirmedAmount:cents.optional()}).parse(v)).handler(async({data})=>{const db=await admin(data.code);const current=await snapshot();
if (data.sourceKey.startsWith("direct-sale:")) throw Error("Para confirmar un cobro, vincula el ingreso recibido desde Finanzas → Deudas → Ventas y cobros de Stock.");
if (data.sourceKey.startsWith("cyberdoc-cut:")) {
  const cut = current.cyberdocPayouts.find(item => item.key === data.sourceKey);
  if (cut?.paidOn) return current;
  if (!cut?.closed || cut.missing.length || !cut.amount || cut.amount !== data.confirmedAmount)
    throw Error("El depósito debe coincidir con el importe completo del corte de Cyberdoc.");
  const klar = current.accounts.filter(account => account.name.trim().toLowerCase() === "klar");
  if (klar.length !== 1 || klar[0].id !== data.account) throw Error("Selecciona la cuenta Klar.");
  const result = await db.rpc("ma2_finance_post_reconciled", {
    p_id: crypto.randomUUID(), p_source: cut.key, p_kind: "income", p_account: klar[0].id,
    p_amount: cut.amount, p_date: data.date, p_category: "Depósito Cyberdoc",
    p_note: "Corte Cyberdoc " + cut.date, p_received: null, p_previous: false,
  });
  if (result.error) throw Error("No se pudo registrar el depósito de Cyberdoc.");
  return snapshot();
}
const source=current.sources.find(s=>s.key===data.sourceKey);
if (data.sourceKey.startsWith("stock-cost:") && current.moves.some(move =>
  !move.voided_at && data.sourceKey === `stock-cost:${move.stock_purchase_for}`))
  throw Error("Esta compra ya tiene un egreso vinculado.");
if (source?.bankTransfer) {
  const result = await db.rpc("ma2_finance_match_bank_email", {
    p_id: crypto.randomUUID(), p_transfer: source.bankTransfer, p_kind: source.kind, p_account: data.account,
    p_manual: null, p_previous: data.includePrevious === true,
  });
  if (result.error) throw Error(result.error.message || "No se pudo conciliar el aviso bancario");
  return snapshot();
}
const debt=current.debts.find(d=>`debt:${d.id}`===data.sourceKey);if(!source&&!debt)throw Error("Movimiento no disponible");if(data.includePrevious&&!canIncludePrevious(source?.receivedAt))throw Error("La conciliación de medianoche terminó. Registra este pago en el día nuevo.");const r=await db.rpc("ma2_finance_post_reconciled",{p_id:crypto.randomUUID(),p_source:data.sourceKey,p_kind:source?.kind||(debt!.kind==="receivable"?"income":"expense"),p_account:data.account,p_amount:source?.amount||Number(debt!.amount_cents),p_date:source?.date||data.date,p_category:source?.category||"Liquidación de deuda",p_note:source?.title||debt!.name,p_received:source?.receivedAt||null,p_previous:data.includePrevious===true});if(r.error)throw Error("No se pudo conciliar. Actualiza y revisa el corte.");return snapshot();});
export const financeVoid=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({moveId:id}).parse(v)).handler(async({data})=>{const db=await admin(data.code);const r=await db.from("ma2_finance_moves").update({voided_at:new Date().toISOString(),source_key:null}).eq("id",data.moveId).is("voided_at",null);if(r.error)throw Error("No se pudo anular");return snapshot();});
export const financeAddDebt=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({kind:z.enum(["receivable","payable"]),name:z.string().trim().min(1).max(150),amount:cents,due:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),note:z.string().max(400)}).parse(v)).handler(async({data})=>{const db=await admin(data.code);const r=await db.from("ma2_finance_debts").insert({kind:data.kind,name:data.name,amount_cents:data.amount,due_on:data.due,note:data.note});if(r.error)throw Error("No se pudo registrar deuda");return snapshot();});
export const financeLinkManual = createServerFn({method:"POST"})
  .validator((v:unknown)=>auth.extend({sourceKey:z.string().max(180),account:id,moveId:id}).parse(v))
  .handler(async ({data}) => {
    const db = await admin(data.code);
    const source = (await snapshot()).sources.find(s=>s.key===data.sourceKey && s.bankTransfer);
    if (!source?.bankTransfer) throw Error("Aviso bancario no disponible");
    const result = await db.rpc("ma2_finance_match_bank_email", {
      p_id: crypto.randomUUID(), p_transfer: source.bankTransfer, p_kind: source.kind, p_account: data.account,
      p_manual: data.moveId, p_previous: false,
    });
    if (result.error) throw Error(result.error.message || "No se pudo vincular el movimiento manual");
    return snapshot();
  });
export const financeMoveToToday = createServerFn({method:"POST"})
  .validator((v:unknown)=>auth.extend({moveId:id}).parse(v))
  .handler(async ({data}) => {
    const db = await admin(data.code);
    const result = await db.rpc("ma2_finance_move_to_today", {p_move:data.moveId});
    if (result.error) throw Error(result.error.message || "No se pudo corregir la fecha");
    return snapshot();
  });
const cutAmounts = auth.extend({
  counted: z.number().int().min(-100000000).max(100000000),
  excluded: z.array(id).max(1000),
  reviewed: z.array(id).max(1000),
  additional: z.array(id).max(1000),
});
async function saveSelectedCut(data: z.infer<typeof cutAmounts>, cutId: string | null, account: string | null, day: string | null) {
  const db = await admin(data.code);
  const result = await db.rpc("ma2_finance_save_expanded_cut", {
    p_cut:cutId, p_account:account, p_day:day, p_counted:data.counted,
    p_excluded:data.excluded, p_reviewed:data.reviewed, p_additional:data.additional,
  });
  if (result.error) throw Error(result.error.message || "No se pudo guardar el corte");
  return snapshot();
}
export const financeCut = createServerFn({method:"POST"})
  .validator((v:unknown)=>cutAmounts.extend({account:id,date}).parse(v))
  .handler(({data})=>saveSelectedCut(data,null,data.account,data.date));
export const financeConfirmCut = createServerFn({method:"POST"})
  .validator((v:unknown)=>cutAmounts.extend({cutId:id}).parse(v))
  .handler(({data})=>saveSelectedCut(data,data.cutId,null,null));
export const financeDeleteCut=createServerFn({method:"POST"}).validator((v:unknown)=>auth.extend({cutId:id}).parse(v)).handler(async({data})=>{const db=await admin(data.code);const r=await db.from("ma2_finance_cuts").update({deleted_at:new Date().toISOString()}).eq("id",data.cutId).is("deleted_at",null);if(r.error)throw Error("No se pudo eliminar el corte");return snapshot();});
