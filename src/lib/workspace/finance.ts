export type FinanceAccount={id:string;name:string;opening_cents:number;created_at:string};
export type FinanceMove={id:string;kind:"income"|"expense"|"transfer";account_id:string;to_account_id:string|null;amount_cents:number;occurred_on:string;category:string;note:string;reference:string;source_key:string|null;sale_payment_for?:string|null;stock_purchase_for?:string|null;voided_source_key?:string|null;voided_at:string|null;created_at?:string};
export type FinanceSource={key:string;kind:"income"|"expense";amount:number;date:string;category:string;title:string;receivedAt?:string;reference?:string|null;bankTransfer?:string;legacyKeys?:string[]};
export type FinanceDebt={id:string;kind:"receivable"|"payable";name:string;amount_cents:number;due_on:string|null;note:string;created_at:string};
export const STOCK_SALE_PAYMENT_METHODS = ["Transferencia", "Efectivo", "Tarjeta", "Otro"] as const;
export type StockSalePaymentMethod = typeof STOCK_SALE_PAYMENT_METHODS[number];
export type StockSaleForPayment = {
  id: string; stockId: string; title: string; client: string; amount: number; day: string; credit: boolean;
  paymentMethod?: string;
};

export function stockSalePaymentBalance(sale: StockSaleForPayment, moves: FinanceMove[]) {
  const payments = moves.filter(move => move.sale_payment_for === sale.id);
  const paid = payments.reduce((sum, move) => move.voided_at ? sum : sum + Number(move.amount_cents), 0);
  const remaining = Math.max(0, sale.amount - paid);
  const available = moves.filter(move => move.kind === "income" && !move.voided_at &&
    !move.source_key && !move.sale_payment_for &&
    move.reference.trim().length >= 3 && Number(move.amount_cents) <= remaining);
  return { payments, paid, remaining, available };
}
export const financeToday=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Monterrey",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export function financeClock(value=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Monterrey",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(value);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value||"";
 const day=`${get("year")}-${get("month")}-${get("day")}`;
 const previous=new Date(`${day}T00:00:00Z`);previous.setUTCDate(previous.getUTCDate()-1);
 return {day,previous:previous.toISOString().slice(0,10),reconciling:get("hour")==="00"&&Number(get("minute"))<30};
}
export function canIncludePrevious(receivedAt:string|undefined,now=new Date()){
 if(!receivedAt)return false;
 const receipt=financeClock(new Date(receivedAt)),current=financeClock(now);
 return receipt.reconciling&&current.reconciling&&receipt.day===current.day;
}
export function cashBalance(account: FinanceAccount,moves:FinanceMove[],until="9999-12-31"){
 return Number(account.opening_cents)+moves.filter(m=>!m.voided_at&&m.occurred_on<=until).reduce((n,m)=>n+(m.account_id===account.id?(m.kind==="income"?Number(m.amount_cents):-Number(m.amount_cents)):0)+(m.to_account_id===account.id?Number(m.amount_cents):0),0);
}
export function cashTotals(moves:FinanceMove[],from:string,to:string){const rows=moves.filter(m=>!m.voided_at&&m.occurred_on>=from&&m.occurred_on<=to);const income=rows.filter(m=>m.kind==="income").reduce((n,m)=>n+Number(m.amount_cents),0),expense=rows.filter(m=>m.kind==="expense").reduce((n,m)=>n+Number(m.amount_cents),0);return {income,expense,net:income-expense};}


export function chronologicalMoves(moves: FinanceMove[]) {
  return [...moves].sort((a, b) =>
    a.occurred_on.localeCompare(b.occurred_on) ||
    (a.created_at || "").localeCompare(b.created_at || "") ||
    a.id.localeCompare(b.id),
  );
}

export function chronologicalSources(sources: FinanceSource[]) {
  return [...sources].sort((a, b) =>
    a.date.localeCompare(b.date) ||
    (a.receivedAt || "").localeCompare(b.receivedAt || "") ||
    a.key.localeCompare(b.key),
  );
}

export function chronologicalCuts<T extends { id: string; cut_on: string }>(cuts: T[]) {
  return [...cuts].sort((a, b) =>
    a.cut_on.localeCompare(b.cut_on) || a.id.localeCompare(b.id),
  );
}

export function movesForCut(moves: FinanceMove[], accountId: string, day: string) {
  return chronologicalMoves(moves.filter(move => !move.voided_at && move.occurred_on === day &&
    (move.account_id === accountId || move.to_account_id === accountId)));
}

type StockPurchase = { id: string; platform: string; parent_stock_id: string | null; acquired_on: string | null; cost: number | null };

export function stockExpenseSource(row: StockPurchase): FinanceSource | null {
  const amount = Math.round(Number(row.cost) * 100);
  if (row.parent_stock_id || !row.acquired_on || !Number.isSafeInteger(amount) || amount <= 0) return null;
  return { key: `stock-cost:${row.id}`, kind: "expense", amount, date: row.acquired_on, category: "Compra de stock", title: row.platform };
}

/** Inventory records are review candidates until their source is linked to a live movement. */
export function inventorySourcesToReview(sources: FinanceSource[], moves: FinanceMove[]) {
  const linked = new Set(moves.filter(move => !move.voided_at).flatMap(move =>
    [move.source_key, move.stock_purchase_for ? `stock-cost:${move.stock_purchase_for}` : null]
  ));
  return chronologicalSources(sources.filter(source =>
    (source.key.startsWith("direct-sale:") || source.key.startsWith("stock-cost:")) && !linked.has(source.key)
  )).reverse();
}
