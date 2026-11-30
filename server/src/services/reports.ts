// Loads month data from MongoDB and runs the pure report calculation.
// Opening balances: explicit values stored on the Period win; otherwise the previous month's closing.
import { Entry } from '../models/Entry.js';
import { Period } from '../models/Period.js';
import { closingBalances, computeMonthReport, qtyKey, type MonthReport, type Quantities } from '../domain/report.js';
import type { EntryKind, ProductDto, RawMaterialDto } from '../domain/types.js';
import { listProducts, listRaws } from './catalog.js';

const MAX_CARRY_DEPTH = 60;

export interface Openings {
  raw: Record<string, number>;
  product: Record<string, number>;
}

export interface MonthData {
  report: MonthReport;
  locked: boolean;
  explicit: Openings;
  auto: Openings;
}

const monthIndex = (year: number, month: number): number => year * 12 + (month - 1);
const fromIndex = (index: number): { year: number; month: number } => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });

export async function loadQuantities(year: number, month: number): Promise<Quantities> {
  const rows = await Entry.aggregate<{ _id: { kind: EntryKind; item: unknown; date: string; brigade: number | null }; qty: number }>([
    { $match: { year, month } },
    { $group: { _id: { kind: '$kind', item: '$item', date: '$date', brigade: '$brigade' }, qty: { $sum: '$qty' } } },
  ]);
  const quantities: Quantities = new Map();
  for (const row of rows) {
    const day = Number(row._id.date.slice(8, 10));
    quantities.set(qtyKey(row._id.kind, String(row._id.item), day, row._id.brigade ?? 0), row.qty);
  }
  return quantities;
}

function mapToRecord(value: unknown): Record<string, number> {
  if (!value) return {};
  if (value instanceof Map) return Object.fromEntries(value as Map<string, number>);
  return { ...(value as Record<string, number>) };
}

/** Earliest month that has any entry or stored period; months before it start from zero. */
async function earliestDataMonth(): Promise<number | null> {
  const [entry, period] = await Promise.all([
    Entry.findOne({}, { year: 1, month: 1 }).sort({ year: 1, month: 1 }).lean(),
    Period.findOne({}, { year: 1, month: 1 }).sort({ year: 1, month: 1 }).lean(),
  ]);
  const candidates = [entry, period].filter(Boolean).map((d) => monthIndex(d!.year, d!.month));
  return candidates.length ? Math.min(...candidates) : null;
}

export class ReportLoader {
  private readonly cache = new Map<number, MonthData>();
  private catalog: Promise<{ raws: RawMaterialDto[]; products: ProductDto[] }> | null = null;
  private earliest: Promise<number | null> | null = null;

  private loadCatalog() {
    this.catalog ??= Promise.all([listRaws(), listProducts()]).then(([raws, products]) => ({ raws, products }));
    return this.catalog;
  }

  async month(year: number, month: number, depth = 0): Promise<MonthData> {
    const index = monthIndex(year, month);
    const cached = this.cache.get(index);
    if (cached) return cached;

    const [{ raws, products }, quantities, period] = await Promise.all([
      this.loadCatalog(),
      loadQuantities(year, month),
      Period.findOne({ year, month }).lean(),
    ]);
    const explicit: Openings = { raw: mapToRecord(period?.rawOpening), product: mapToRecord(period?.productOpening) };
    const auto = await this.carriedOpenings(index, depth);
    const report = computeMonthReport({
      year,
      month,
      raws,
      products,
      quantities,
      rawOpening: { ...auto.raw, ...explicit.raw },
      productOpening: { ...auto.product, ...explicit.product },
    });
    const data: MonthData = { report, locked: Boolean(period?.locked), explicit, auto };
    this.cache.set(index, data);
    return data;
  }

  private async carriedOpenings(index: number, depth: number): Promise<Openings> {
    this.earliest ??= earliestDataMonth();
    const earliest = await this.earliest;
    if (earliest === null || index <= earliest || depth >= MAX_CARRY_DEPTH) return { raw: {}, product: {} };
    const prev = fromIndex(index - 1);
    const previous = await this.month(prev.year, prev.month, depth + 1);
    return closingBalances(previous.report);
  }
}

export async function isMonthLocked(year: number, month: number): Promise<boolean> {
  const period = await Period.findOne({ year, month }, { locked: 1 }).lean();
  return Boolean(period?.locked);
}
