import type { StockItem } from './types';
import { duplicateRegistration } from './registration.ts';

/** A deleted row is absent from current stock; audit snapshots never reserve an account. */
export function duplicateComplete(items: StockItem[], item: Pick<StockItem, 'id' | 'businessId' | 'stockKind' | 'platform' | 'username' | 'packageAccesses'>) {
  if (item.packageAccesses?.length || item.stockKind !== 'profile') {
    const match = items.find(row => duplicateRegistration([row], item));
    if (match) return match;
  }
  const normalized = (value: string) => value.trim().toLowerCase();
  if (item.stockKind === 'profile' || !item.username.trim()) return undefined;
  return items.find(row => row.id !== item.id && row.businessId === item.businessId && row.stockKind !== 'profile'
    && normalized(row.platform) === normalized(item.platform) && normalized(row.username) === normalized(item.username));
}
