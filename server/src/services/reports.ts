// Loads month data from MongoDB and runs the pure report calculation.
// Opening balances: explicit values stored on the Period win. The previous month's closing is only offered as the
// warehouse's suggested opening (`auto`); the monthly report itself never carries it over.
// The carry is computed forward from the earliest month with data, using one aggregate and one
// Period query for the whole range (no recursion, no depth limit).
import { Entry } from '../models/Entry.js';
import { Period } from '../models/Period.js';
import { Sale } from '../models/Sale.js';
import { closingBalances, computeMonthReport, qtyKey, type MonthReport, type Quantities } from '../domain/report.js';
import { BRIGADE_NUMBERS, type EntryKind, type ProductDto, type RawMaterialDto } from '../domain/types.js';
import { unapprovedProductionFilter } from './approvalFilter.js';
import { listProducts, listRaws } from './catalog.js';

export interface Openings {
  raw: Record<string, number>;
  product: Record<string, number>;
}

export interface MonthData {
  report: MonthReport;
  /**
   * The warehouse's finished-goods ledger of the month: the same production, but sold = the nakladnoys (Sotuv),
   * rolled forward from earlier months. The monthly `report` knows nothing about nakladnoys.
   */
  stock: MonthReport;
  locked: boolean;
  explicit: Openings;
  auto: Openings;
}

const monthIndex = (year: number, month: number): number => year * 12 + (month - 1);
const fromIndex = (index: number): { year: number; month: number } => ({ year: Math.floor(index / 12), month: (index % 12) + 1 });

/**
 * Warehouse rows (no brigade) and core brigades only. Added brigades never move stock, totals or
 * carried openings, even when shown in the app (showInReports): the in-app warehouse and closing
 * figures must always match the Excel export. Their own figures come from services/extraBrigades.ts.
 */
const COUNTED_ENTRIES = { brigade: { $in: [null, ...BRIGADE_NUMBERS] } };

interface AggregatedRow {
  _id: { year: number; month: number; kind: EntryKind; item: unknown; date: string; brigade: number | null };
  qty: number;
}

/** Quantities for every month in [fromIndex, toIndex], keyed by month index. */
async function loadQuantitiesRange(from: number, to: number): Promise<Map<number, Quantities>> {
  const start = fromIndex(from);
  const end = fromIndex(to);
  // Packs of shifts the warehouse manager has not approved yet are not counted (nothing is left out while the feature is off).
  const unapproved = await unapprovedProductionFilter();
  const rows = await Entry.aggregate<AggregatedRow>([
    {
      $match: {
        $and: [
          { $or: [{ year: { $gt: start.year } }, { year: start.year, month: { $gte: start.month } }] },
          { $or: [{ year: { $lt: end.year } }, { year: end.year, month: { $lte: end.month } }] },
          COUNTED_ENTRIES,
          unapproved,
        ],
      },
    },
    {
      $group: {
        _id: { year: '$year', month: '$month', kind: '$kind', item: '$item', date: '$date', brigade: '$brigade' },
        qty: { $sum: '$qty' },
      },
    },
  ]);
  const byMonth = new Map<number, Quantities>();
  for (const row of rows) {
    const index = monthIndex(row._id.year, row._id.month);
    const quantities = byMonth.get(index) ?? new Map<string, number>();
    const day = Number(row._id.date.slice(8, 10));
    quantities.set(qtyKey(row._id.kind, String(row._id.item), day, row._id.brigade ?? 0), row.qty);
    byMonth.set(index, quantities);
  }
  return byMonth;
}

/** Packs of active nakladnoys per month, keyed like the report's warehouse sales (`product_sale`, brigade 0). */
async function loadNakladnoySalesRange(from: number, to: number): Promise<Map<number, Quantities>> {
  const start = fromIndex(from);
  const end = fromIndex(to);
  const rows = await Sale.aggregate<{ _id: { year: number; month: number; date: string; product: unknown }; packs: number }>([
    {
      $match: {
        status: 'active',
        $and: [
          { $or: [{ year: { $gt: start.year } }, { year: start.year, month: { $gte: start.month } }] },
          { $or: [{ year: { $lt: end.year } }, { year: end.year, month: { $lte: end.month } }] },
        ],
      },
    },
    { $unwind: '$lines' },
    { $group: { _id: { year: '$year', month: '$month', date: '$date', product: '$lines.product' }, packs: { $sum: '$lines.packs' } } },
  ]);
  const byMonth = new Map<number, Quantities>();
  for (const row of rows) {
    const index = monthIndex(row._id.year, row._id.month);
    const quantities = byMonth.get(index) ?? new Map<string, number>();
    quantities.set(qtyKey('product_sale', String(row._id.product), Number(row._id.date.slice(8, 10)), 0), row.packs);
    byMonth.set(index, quantities);
  }
  return byMonth;
}

/** The month's quantities with the report's own warehouse sales swapped for the nakladnoys. */
function withNakladnoySales(quantities: Quantities, sales: Quantities | undefined): Quantities {
  const stock: Quantities = new Map();
  for (const [key, qty] of quantities) if (!key.startsWith('product_sale|')) stock.set(key, qty);
  for (const [key, qty] of sales ?? []) stock.set(key, qty);
  return stock;
}

function mapToRecord(value: unknown): Record<string, number> {
  if (!value) return {};
  if (value instanceof Map) return Object.fromEntries(value as Map<string, number>);
  return { ...(value as Record<string, number>) };
}

/** Earliest month that has any entry or stored period; months before it start from zero. */
async function earliestDataMonth(): Promise<number | null> {
  const [entry, period] = await Promise.all([
    Entry.findOne(COUNTED_ENTRIES, { year: 1, month: 1 }).sort({ year: 1, month: 1 }).lean(),
    Period.findOne({}, { year: 1, month: 1 }).sort({ year: 1, month: 1 }).lean(),
  ]);
  const candidates = [entry, period].filter(Boolean).map((d) => monthIndex(d!.year, d!.month));
  return candidates.length ? Math.min(...candidates) : null;
}

export class ReportLoader {
  private catalog: { raws: RawMaterialDto[]; products: ProductDto[] } | null = null;

  async month(year: number, month: number): Promise<MonthData> {
    const target = monthIndex(year, month);
    const earliest = await earliestDataMonth();
    const first = earliest === null ? target : Math.min(earliest, target);
    if (this.catalog === null) {
      const [loadedRaws, loadedProducts] = await Promise.all([listRaws(), listProducts()]);
      // Test-only grades are never part of the common report (they carry no counted entries anyway).
      this.catalog = { raws: loadedRaws, products: loadedProducts.filter((p) => !p.testOnly) };
    }
    const raws: RawMaterialDto[] = this.catalog.raws;
    const products: ProductDto[] = this.catalog.products;

    const [quantitiesByMonth, salesByMonth, periods] = await Promise.all([
      loadQuantitiesRange(first, target),
      loadNakladnoySalesRange(first, target),
      Period.find({ $or: monthRangeFilter(first, target) }).lean(),
    ]);
    const periodByMonth = new Map(periods.map((p) => [monthIndex(p.year, p.month), p]));

    let carried: Openings = { raw: {}, product: {} };
    let result: MonthData | null = null;
    for (let index = first; index <= target; index += 1) {
      const { year: y, month: m } = fromIndex(index);
      const period = periodByMonth.get(index);
      const explicit: Openings = { raw: mapToRecord(period?.rawOpening), product: mapToRecord(period?.productOpening) };
      const quantities = quantitiesByMonth.get(index) ?? new Map();
      // The warehouse stock keeps rolling forward month to month, its sales being the nakladnoys ...
      const stockReport = computeMonthReport({
        year: y,
        month: m,
        raws,
        products,
        quantities: withNakladnoySales(quantities, salesByMonth.get(index)),
        rawOpening: { ...carried.raw, ...explicit.raw },
        productOpening: { ...carried.product, ...explicit.product },
      });
      // ... but the monthly report is the brigadiers' own: it starts from the opening balances set for that
      // month and never inherits the previous month's leftovers.
      const report =
        index === target
          ? computeMonthReport({ year: y, month: m, raws, products, quantities, rawOpening: explicit.raw, productOpening: explicit.product })
          : stockReport;
      result = { report, stock: stockReport, locked: Boolean(period?.locked), explicit, auto: carried };
      carried = closingBalances(stockReport);
    }
    return result!;
  }
}

/** Filter list matching every (year, month) between two month indexes, inclusive. */
function monthRangeFilter(from: number, to: number): { year: number; month: number }[] {
  const months: { year: number; month: number }[] = [];
  for (let index = from; index <= to; index += 1) months.push(fromIndex(index));
  return months;
}

export async function isMonthLocked(year: number, month: number): Promise<boolean> {
  const period = await Period.findOne({ year, month }, { locked: 1 }).lean();
  return Boolean(period?.locked);
}
