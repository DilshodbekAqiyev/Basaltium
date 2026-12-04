import type { ReceiptDto } from '@/lib/types';

export interface ReceiptTotals {
  count: number;
  /** Quantity on the delivery notes. */
  invoice: number;
  /** Quantity accepted at the plant. */
  accepted: number;
  wagons: number;
}

export type GroupMode = 'day' | 'month' | 'source';

export interface ReceiptGroup extends ReceiptTotals {
  key: string;
  /** 'YYYY-MM-DD' (day view), 'YYYY-MM' (month view), null in the source view. */
  period: string | null;
  item: string;
  /** Source view only. */
  supplier: string | null;
  /** Delivered by rail (wagons entered): summed apart from truck deliveries of the same material. */
  rail: boolean;
}

/** Rail deliveries carry a wagon count; trucks do not. */
export const isRail = (row: Pick<ReceiptDto, 'wagons'>): boolean => (row.wagons ?? 0) > 0;

export const RAIL_SUFFIX = '(ТЕМИР ЙУЛ)';

/** "Доломитовый щебень … (ТЕМИР ЙУЛ)" for rail deliveries, as on the paper sheets. */
export const materialLabel = (name: string, rail: boolean): string => (rail ? `${name} ${RAIL_SUFFIX}` : name);

const EMPTY: ReceiptTotals = { count: 0, invoice: 0, accepted: 0, wagons: 0 };

function addReceipt(totals: ReceiptTotals, row: ReceiptDto): ReceiptTotals {
  return {
    count: totals.count + 1,
    invoice: totals.invoice + row.invoiceQty,
    accepted: totals.accepted + row.acceptedQty,
    wagons: totals.wagons + (row.wagons ?? 0),
  };
}

export function totalsOf(rows: readonly ReceiptDto[]): ReceiptTotals {
  return rows.reduce((acc, row) => addReceipt(acc, row), EMPTY);
}

/**
 * Rows summed per day, per month or per source (supplier). Always split by raw material:
 * different materials are never added together.
 */
export function groupReceipts(rows: readonly ReceiptDto[], mode: GroupMode, itemOrder: (item: string) => number): ReceiptGroup[] {
  const groups = new Map<string, ReceiptGroup>();
  for (const row of rows) {
    const period = mode === 'day' ? row.date : mode === 'month' ? row.date.slice(0, 7) : null;
    const supplier = mode === 'source' ? row.supplier : null;
    const rail = isRail(row);
    const key = `${period ?? ''}|${row.item}|${supplier ?? ''}|${rail ? 'rail' : 'truck'}`;
    const prev = groups.get(key) ?? { ...EMPTY, key, period, item: row.item, supplier, rail };
    groups.set(key, { ...prev, ...addReceipt(prev, row) });
  }
  return [...groups.values()].sort(
    (a, b) =>
      (a.period ?? '').localeCompare(b.period ?? '') ||
      itemOrder(a.item) - itemOrder(b.item) ||
      (a.supplier ?? '').localeCompare(b.supplier ?? '') ||
      Number(a.rail) - Number(b.rail),
  );
}
