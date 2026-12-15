import { daysRemaining } from "../stock/traffic-light.ts";

export function customerWarrantyQuote(deliveredOn: string | null, reportedOn: string, paidCents: number, baseDays = 25) {
  const used = daysRemaining(reportedOn, deliveredOn || "");
  const eligible = deliveredOn !== null && used !== null && used >= 0 && used < baseDays && paidCents > 0;
  const remainingDays = eligible ? baseDays - used : 0;
  return { usedDays: deliveredOn && used !== null && used >= 0 ? used : null,
    eligible, remainingDays, suggestedCents: Math.round(paidCents * remainingDays / baseDays) };
}
