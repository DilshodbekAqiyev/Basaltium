// Dashboard insights for the directors: production quality, norm deviation, brigade ranking and raw-material cover.
// Everything is computed from data already in the database; nothing here is entered by hand.
import { BRIGADE_NUMBERS, type ProductDto, type ProductSection } from '../domain/types.js';
import type { MonthReport } from '../domain/report.js';
import { Entry } from '../models/Entry.js';
import { unapprovedProductionFilter } from './approvalFilter.js';
import { listProducts } from './catalog.js';
import { ReportLoader } from './reports.js';
import { salesOverview } from './sales.js';
import { getSettings, withCoreBrigades } from './settings.js';

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

/** Over the norm by more than this percentage counts as a deviation. */
export const NORM_ALERT_PCT = 5;

const SECTIONS: ProductSection[] = ['main', 'nk', 'sort2', 'sort3'];

export const tonsPerPack = (p: Pick<ProductDto, 'length' | 'width' | 'thickness' | 'perPack' | 'density'>): number =>
  ((p.length * p.width * p.thickness * p.perPack) / 1e9) * (p.density / 1000);

interface MonthFigures {
  tons: number;
  packs: number;
  m3: number;
  bySection: Record<ProductSection, number>;
}

function monthFigures(report: MonthReport): MonthFigures {
  const rows = report.productSections.flatMap((s) => s.rows);
  const bySection = { main: 0, nk: 0, sort2: 0, sort3: 0 } as Record<ProductSection, number>;
  for (const row of rows) bySection[row.item.section] += row.produced * tonsPerPack(row.item);
  return {
    tons: sum(report.brigadeProductionTons),
    packs: sum(rows.map((r) => r.produced)),
    m3: sum(rows.map((r) => (r.item.length * r.item.width * r.item.thickness * r.item.perPack * r.produced) / 1e9)),
    bySection,
  };
}

export interface ComparisonPoint {
  year: number;
  month: number;
  tons: number;
  packs: number;
  m3: number;
  soldTons: number;
  soldAmount: number | null;
}

export interface SortShare {
  section: ProductSection;
  tons: number;
  previousTons: number;
}

export interface NormDeviation {
  id: string;
  name: string;
  unit: string;
  norm: number;
  actual: number | null;
  /** Percent over (+) or under (−) the norm. */
  deltaPct: number | null;
  /** Quantity used above the norm for the month's production, in the item's unit. */
  excess: number | null;
  /** Per core brigade (index lines up with `brigades`): usage per ton, null without production. */
  byBrigade: (number | null)[];
}

export interface BrigadeRank {
  number: number;
  name: string;
  tons: number;
  shifts: number;
  tonsPerShift: number | null;
  dayTons: number;
  nightTons: number;
  dayShifts: number;
  nightShifts: number;
  /** Raw materials used more than NORM_ALERT_PCT over the norm. */
  overNorm: number;
  /** Mean percent over the norm across the raw materials that have one. */
  avgDeltaPct: number | null;
}

export interface RawCover {
  id: string;
  name: string;
  unit: string;
  opening: number;
  incoming: number;
  used: number;
  closing: number;
  avgDaily: number | null;
  daysLeft: number | null;
}

export interface ProductionInsights {
  comparison: { current: ComparisonPoint; previous: ComparisonPoint; lastYear: ComparisonPoint };
  sorts: SortShare[];
  norms: NormDeviation[];
  brigades: BrigadeRank[];
  rawCover: RawCover[];
}

const previousMonth = (year: number, month: number): { year: number; month: number } =>
  month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };

async function point(loader: ReportLoader, year: number, month: number): Promise<{ point: ComparisonPoint; figures: MonthFigures }> {
  const [data, sold] = await Promise.all([loader.month(year, month), salesOverview(year, month)]);
  const figures = monthFigures(data.report);
  return { point: { year, month, tons: figures.tons, packs: figures.packs, m3: figures.m3, soldTons: sold.tons, soldAmount: sold.amount }, figures };
}

function normRows(report: MonthReport): NormDeviation[] {
  const tons = sum(report.brigadeProductionTons);
  return report.rawSections
    .flatMap((s) => s.rows)
    .filter((r) => r.item.normDisplay === 'number' && r.item.norm !== null)
    .map((r) => {
      const norm = r.item.norm as number;
      const actual = tons > 0 ? r.total / tons : null;
      return {
        id: r.item.id,
        name: r.item.name,
        unit: r.item.unit,
        norm,
        actual,
        deltaPct: actual !== null && norm > 0 ? ((actual - norm) / norm) * 100 : null,
        excess: actual !== null ? (actual - norm) * tons : null,
        byBrigade: BRIGADE_NUMBERS.map((_, i) => (report.brigadeProductionTons[i] > 0 ? r.byBrigade[i] / report.brigadeProductionTons[i] : null)),
      };
    });
}

interface ShiftTons {
  brigade: number;
  shift: 'day' | 'night';
  tons: number;
}

/** Tons made per brigade and shift, and the number of shifts each brigade reported. */
async function shiftFigures(year: number, month: number, products: ProductDto[]): Promise<{ tons: ShiftTons[]; shifts: Map<string, number> }> {
  const perPack = new Map(products.map((p) => [p.id, tonsPerPack(p)]));
  const unapproved = await unapprovedProductionFilter();
  const [made, reported] = await Promise.all([
    Entry.aggregate<{ _id: { brigade: number; shift: 'day' | 'night'; item: unknown }; qty: number }>([
      { $match: { year, month, kind: 'product_out', brigade: { $in: [...BRIGADE_NUMBERS] }, ...unapproved } },
      { $group: { _id: { brigade: '$brigade', shift: '$shift', item: '$item' }, qty: { $sum: '$qty' } } },
    ]),
    Entry.aggregate<{ _id: { brigade: number; shift: 'day' | 'night' }; shifts: number }>([
      { $match: { year, month, kind: { $in: ['raw_use', 'product_out'] }, brigade: { $in: [...BRIGADE_NUMBERS] } } },
      { $group: { _id: { brigade: '$brigade', shift: '$shift', date: '$date' } } },
      { $group: { _id: { brigade: '$_id.brigade', shift: '$_id.shift' }, shifts: { $sum: 1 } } },
    ]),
  ]);
  const tons = new Map<string, ShiftTons>();
  for (const row of made) {
    const key = `${row._id.brigade}|${row._id.shift}`;
    const entry = tons.get(key) ?? { brigade: row._id.brigade, shift: row._id.shift, tons: 0 };
    entry.tons += row.qty * (perPack.get(String(row._id.item)) ?? 0);
    tons.set(key, entry);
  }
  return { tons: [...tons.values()], shifts: new Map(reported.map((r) => [`${r._id.brigade}|${r._id.shift}`, r.shifts])) };
}

export function rawCover(data: Awaited<ReturnType<ReportLoader['month']>>, daysElapsed: number): RawCover[] {
  return data.stock.rawSections
    .flatMap((s) => s.rows)
    .filter((r) => r.item.trackStock && (r.closing !== 0 || r.incoming !== 0 || r.total !== 0))
    .map((r) => {
      const avgDaily = daysElapsed > 0 && r.total > 0 ? r.total / daysElapsed : null;
      return {
        id: r.item.id,
        name: r.item.name,
        unit: r.item.unit,
        opening: r.opening,
        incoming: r.incoming,
        used: r.total,
        closing: r.closing,
        avgDaily,
        daysLeft: avgDaily !== null ? Math.max(r.closing, 0) / avgDaily : null,
      };
    });
}

/** `today` is the factory's current date; it sets how many days of the month have passed. */
export async function productionInsights(year: number, month: number, today: string): Promise<ProductionInsights> {
  const loader = new ReportLoader();
  const prev = previousMonth(year, month);
  const [current, previous, lastYear, data, products, settings] = await Promise.all([
    point(loader, year, month),
    point(loader, prev.year, prev.month),
    point(loader, year - 1, month),
    loader.month(year, month),
    listProducts(),
    getSettings(),
  ]);
  const norms = normRows(data.report);
  const figures = await shiftFigures(year, month, products);
  const names = withCoreBrigades(settings).brigades;
  const daysInThisMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const daysElapsed = today.slice(0, 7) === prefix ? Number(today.slice(8, 10)) : today.slice(0, 7) > prefix ? daysInThisMonth : 0;

  const brigades = BRIGADE_NUMBERS.map((number, i): BrigadeRank => {
    const dayTons = figures.tons.find((t) => t.brigade === number && t.shift === 'day')?.tons ?? 0;
    const nightTons = figures.tons.find((t) => t.brigade === number && t.shift === 'night')?.tons ?? 0;
    const dayShifts = figures.shifts.get(`${number}|day`) ?? 0;
    const nightShifts = figures.shifts.get(`${number}|night`) ?? 0;
    const deltas = norms.map((n) => (n.byBrigade[i] !== null && n.norm > 0 ? (((n.byBrigade[i] as number) - n.norm) / n.norm) * 100 : null)).filter((d): d is number => d !== null);
    const tons = data.report.brigadeProductionTons[i];
    return {
      number,
      name: names.find((b) => b.number === number)?.name ?? String(number),
      tons,
      shifts: dayShifts + nightShifts,
      tonsPerShift: dayShifts + nightShifts > 0 ? tons / (dayShifts + nightShifts) : null,
      dayTons,
      nightTons,
      dayShifts,
      nightShifts,
      overNorm: deltas.filter((d) => d > NORM_ALERT_PCT).length,
      avgDeltaPct: deltas.length ? sum(deltas) / deltas.length : null,
    };
  });

  return {
    comparison: { current: current.point, previous: previous.point, lastYear: lastYear.point },
    sorts: SECTIONS.map((section) => ({ section, tons: current.figures.bySection[section], previousTons: previous.figures.bySection[section] })),
    norms,
    brigades,
    rawCover: rawCover(data, daysElapsed),
  };
}
