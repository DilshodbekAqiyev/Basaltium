// Finished-goods stock of the warehouse on one day: the month's opening balance (explicit, else carried over from the
// earlier months) rolled forward day by day with what the core brigades produced and what the nakladnoys sold.
// Only produced goods are in stock, and only what is in stock can be sold (see services/sales.ts assertStock).
import { parseIsoDate } from '../domain/time.js';
import type { ProductSection } from '../domain/types.js';
import { ReportLoader } from './reports.js';

export interface StockRow {
  id: string;
  name: string;
  section: ProductSection;
  perPack: number;
  /** Packs in stock when the day starts. */
  opening: number;
  /** Packs produced that day, all brigades. */
  produced: number;
  /** Packs sold that day. */
  sold: number;
  /** Packs in stock when the day ends (negative when more was sold than was in stock). */
  balance: number;
  m3: number;
  tons: number;
}

export interface StockTotals {
  opening: number;
  produced: number;
  sold: number;
  balance: number;
  m3: number;
  tons: number;
}

export interface StockSheet {
  date: string;
  rows: StockRow[];
  totals: StockTotals;
}

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

/** Day cells are [С (warehouse), brigade 1..4]; an empty cell counts as zero. */
const soldIn = (cells: (number | null)[]): number => cells[0] ?? 0;
const producedIn = (cells: (number | null)[]): number => sum(cells.slice(1).map((v) => v ?? 0));

/**
 * The day whose closing stock stands for a month: today while the month runs, its last day once it is over,
 * its first day while it is still ahead.
 */
export function stockDateOf(year: number, month: number, today: string): string {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const current = today.slice(0, 7);
  if (current === prefix) return today;
  if (current < prefix) return `${prefix}-01`;
  return `${prefix}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
}

export async function finishedGoodsStock(date: string): Promise<StockSheet> {
  const { year, month, day } = parseIsoDate(date);
  // The stock ledger, not the monthly report: its sales are the nakladnoys, so the report's own sales never touch stock.
  const data = await new ReportLoader().month(year, month);
  const rows: StockRow[] = [];
  for (const section of data.stock.productSections) {
    for (const row of section.rows) {
      const { item } = row;
      const before = row.days.slice(0, day - 1);
      const today = row.days[day - 1];
      const opening = row.opening + sum(before.map(producedIn)) - sum(before.map(soldIn));
      const produced = producedIn(today);
      const sold = soldIn(today);
      const balance = opening + produced - sold;
      // A deactivated grade stays listed only while it still has stock or movement.
      if (!item.active && opening === 0 && produced === 0 && sold === 0 && balance === 0) continue;
      const m3 = (item.length * item.width * item.thickness * item.perPack * balance) / 1e9;
      rows.push({
        id: item.id,
        name: item.name,
        section: item.section,
        perPack: item.perPack,
        opening,
        produced,
        sold,
        balance,
        m3,
        tons: (m3 * item.density) / 1000,
      });
    }
  }
  const totals: StockTotals = {
    opening: sum(rows.map((r) => r.opening)),
    produced: sum(rows.map((r) => r.produced)),
    sold: sum(rows.map((r) => r.sold)),
    balance: sum(rows.map((r) => r.balance)),
    m3: sum(rows.map((r) => r.m3)),
    tons: sum(rows.map((r) => r.tons)),
  };
  return { date, rows, totals };
}
