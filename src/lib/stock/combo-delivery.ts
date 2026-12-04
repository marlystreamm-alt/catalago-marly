import type { OpsRecord } from "@/lib/workspace/model";

export type ComboService = {
  id: string;
  platform: string;
  months: number;
  expires: string | null;
  gift: boolean;
  originalOrder?: string;
  originalDelivered?: string | null;
};

export function comboServices(record: OpsRecord): ComboService[] {
  try {
    if (record.data.comboServices) return JSON.parse(record.data.comboServices);
    const composition = new Map<string, boolean>(
      (JSON.parse(record.data.comboComposition || "[]") as [string, number, boolean][]).map(([id, , gift]) => [id, gift]),
    );
    return (JSON.parse(record.data.comboStockIds || "[]") as string[]).map(id => ({
      id, platform: "", months: 0, expires: null, gift: composition.get(id) || false,
    }));
  } catch {
    return [];
  }
}
