// Dashboard insights, operations side: sales trend and buyers, finished goods that lie unsold, attendance,
// report discipline and the internal warehouse. Read-only, built from data already in the database.
import { config } from '../config.js';
import { addDays, diffDays, localClock, parseIsoDate } from '../domain/time.js';
import { BRIGADE_NUMBERS } from '../domain/types.js';
import { AttendanceMark } from '../models/Attendance.js';
import { Entry } from '../models/Entry.js';
import { ShiftAssignment } from '../models/Period.js';
import { Sale } from '../models/Sale.js';
import { SpareItem, SpareMove } from '../models/Spare.js';
import { viewsOf } from './sales.js';
import { getSettings, withCoreBrigades } from './settings.js';
import { finishedGoodsStock, stockDateOf } from './stock.js';

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

const TREND_MONTHS = 6;
const TOP = 10;
/** A shift lasts 12 hours: hours above it are overtime. */
const SHIFT_HOURS = 12;
/** A report entered later than this after its shift ended counts as late. */
const LATE_AFTER_HOURS = 2;
const MISSING_LIST = 10;
const SPARE_TOP = 8;
const SPARE_WINDOW_DAYS = 90;
const DAYS_PER_MONTH = 30;

const monthStart = (year: number, month: number): string => `${year}-${String(month).padStart(2, '0')}-01`;
const monthEnd = (year: number, month: number): string => `${year}-${String(month).padStart(2, '0')}-31`;

export interface TrendPoint {
  year: number;
  month: number;
  sales: number;
  cancelled: number;
  m3: number;
  tons: number;
  amount: number | null;
  /** Money per m³ over the priced lines. */
  avgPrice: number | null;
}

export interface BuyerShare {
  name: string;
  sales: number;
  m3: number;
  amount: number | null;
  sharePct: number;
}

export interface ProductRevenue {
  name: string;
  packs: number;
  m3: number;
  amount: number | null;
}

export interface UnsoldStock {
  id: string;
  name: string;
  packs: number;
  tons: number;
  lastSale: string | null;
  /** Days since the last nakladnoy; null while the grade was never sold. */
  idleDays: number | null;
}

export interface AttendanceFigures {
  number: number;
  name: string;
  marks: number;
  worked: number;
  absent: number;
  leave: number;
  absentPct: number | null;
  leavePct: number | null;
  hours: number;
  overtimeHours: number;
}

export interface DisciplineFigures {
  number: number;
  name: string;
  reports: number;
  late: number;
  avgLateHours: number | null;
  missing: number;
}

export interface MissingReport {
  date: string;
  shift: 'day' | 'night';
  brigade: number;
}

export interface SpareUse {
  name: string;
  unit: string;
  out: number;
  moves: number;
}

export interface SpareLow {
  name: string;
  unit: string;
  balance: number;
  monthlyUse: number;
  monthsLeft: number | null;
}

export interface OperationsInsights {
  sales: { trend: TrendPoint[]; buyers: BuyerShare[]; products: ProductRevenue[] };
  unsold: UnsoldStock[];
  attendance: AttendanceFigures[];
  discipline: { brigades: DisciplineFigures[]; missing: MissingReport[] };
  spares: { topUsed: SpareUse[]; low: SpareLow[] };
}

function lastMonths(year: number, month: number, count: number): { year: number; month: number }[] {
  const months: { year: number; month: number }[] = [];
  for (let back = count - 1; back >= 0; back -= 1) {
    const index = year * 12 + (month - 1) - back;
    months.push({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  }
  return months;
}

async function salesInsights(year: number, month: number): Promise<OperationsInsights['sales']> {
  const months = lastMonths(year, month, TREND_MONTHS);
  const first = months[0];
  const docs = await Sale.find({ date: { $gte: monthStart(first.year, first.month), $lte: monthEnd(year, month) } }).lean();
  const views = await viewsOf(docs);
  const trend = months.map(({ year: y, month: m }): TrendPoint => {
    const inMonth = views.filter((s) => s.date.startsWith(`${y}-${String(m).padStart(2, '0')}`));
    const active = inMonth.filter((s) => s.status === 'active');
    const priced = active.flatMap((s) => s.lines).filter((l) => l.amount !== null);
    const amounts = active.map((s) => s.totals.amount).filter((a): a is number => a !== null);
    const pricedM3 = sum(priced.map((l) => l.m3));
    return {
      year: y,
      month: m,
      sales: active.length,
      cancelled: inMonth.length - active.length,
      m3: sum(active.map((s) => s.totals.m3)),
      tons: sum(active.map((s) => s.totals.tons)),
      amount: amounts.length ? sum(amounts) : null,
      avgPrice: pricedM3 > 0 ? sum(priced.map((l) => l.amount as number)) / pricedM3 : null,
    };
  });
  const current = views.filter((s) => s.status === 'active' && s.date.startsWith(monthStart(year, month).slice(0, 7)));
  const totalM3 = sum(current.map((s) => s.totals.m3));
  const buyers = new Map<string, BuyerShare>();
  const products = new Map<string, ProductRevenue>();
  for (const sale of current) {
    const buyer = buyers.get(sale.customer) ?? { name: sale.customer, sales: 0, m3: 0, amount: null, sharePct: 0 };
    buyers.set(sale.customer, {
      ...buyer,
      sales: buyer.sales + 1,
      m3: buyer.m3 + sale.totals.m3,
      amount: sale.totals.amount === null ? buyer.amount : (buyer.amount ?? 0) + sale.totals.amount,
    });
    for (const line of sale.lines) {
      const row = products.get(line.name) ?? { name: line.name, packs: 0, m3: 0, amount: null };
      products.set(line.name, {
        ...row,
        packs: row.packs + line.packs,
        m3: row.m3 + line.m3,
        amount: line.amount === null ? row.amount : (row.amount ?? 0) + line.amount,
      });
    }
  }
  return {
    trend,
    buyers: [...buyers.values()]
      .map((b) => ({ ...b, sharePct: totalM3 > 0 ? (b.m3 / totalM3) * 100 : 0 }))
      .sort((a, b) => b.m3 - a.m3)
      .slice(0, TOP),
    products: [...products.values()].sort((a, b) => b.m3 - a.m3).slice(0, TOP),
  };
}

/** Finished goods in stock, the longest unsold first. */
async function unsoldStock(year: number, month: number, today: string): Promise<UnsoldStock[]> {
  const date = stockDateOf(year, month, today);
  const [sheet, lastSales] = await Promise.all([
    finishedGoodsStock(date),
    Sale.aggregate<{ _id: unknown; last: string }>([
      { $match: { status: 'active', date: { $lte: date } } },
      { $unwind: '$lines' },
      { $group: { _id: '$lines.product', last: { $max: '$date' } } },
    ]),
  ]);
  const last = new Map(lastSales.map((r) => [String(r._id), r.last]));
  return sheet.rows
    .filter((r) => r.balance > 0)
    .map((r): UnsoldStock => {
      const lastSale = last.get(r.id) ?? null;
      return { id: r.id, name: r.name, packs: r.balance, tons: r.tons, lastSale, idleDays: lastSale ? diffDays(lastSale, date) : null };
    })
    .sort((a, b) => (b.idleDays ?? Number.MAX_SAFE_INTEGER) - (a.idleDays ?? Number.MAX_SAFE_INTEGER))
    .slice(0, TOP);
}

async function attendanceInsights(year: number, month: number, names: Map<number, string>): Promise<AttendanceFigures[]> {
  const rows = await AttendanceMark.aggregate<{ _id: number; marks: number; worked: number; absent: number; leave: number; hours: number; overtime: number }>([
    { $match: { date: { $gte: monthStart(year, month), $lte: monthEnd(year, month) }, brigade: { $in: [...BRIGADE_NUMBERS] } } },
    {
      $group: {
        _id: '$brigade',
        marks: { $sum: 1 },
        worked: { $sum: { $cond: [{ $in: ['$status', ['day', 'night']] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
        leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
        hours: { $sum: { $cond: [{ $in: ['$status', ['day', 'night']] }, '$hours', 0] } },
        overtime: { $sum: { $cond: [{ $in: ['$status', ['day', 'night']] }, { $max: [{ $subtract: ['$hours', SHIFT_HOURS] }, 0] }, 0] } },
      },
    },
  ]);
  return BRIGADE_NUMBERS.map((number): AttendanceFigures => {
    const r = rows.find((x) => x._id === number);
    const marks = r?.marks ?? 0;
    return {
      number,
      name: names.get(number) ?? String(number),
      marks,
      worked: r?.worked ?? 0,
      absent: r?.absent ?? 0,
      leave: r?.leave ?? 0,
      absentPct: marks > 0 ? ((r?.absent ?? 0) / marks) * 100 : null,
      leavePct: marks > 0 ? ((r?.leave ?? 0) / marks) * 100 : null,
      hours: r?.hours ?? 0,
      overtimeHours: r?.overtime ?? 0,
    };
  });
}

/** Epoch milliseconds of `hour`:00 on `date` in the factory's time zone. */
function zonedMs(date: string, hour: number): number {
  const { year, month, day } = parseIsoDate(date);
  const guess = Date.UTC(year, month - 1, day, hour);
  const clock = localClock(new Date(guess), config.timeZone);
  const p = parseIsoDate(clock.date);
  return guess - (Date.UTC(p.year, p.month - 1, p.day, clock.hour, clock.minute) - guess);
}

const shiftEndMs = (date: string, shift: 'day' | 'night'): number => (shift === 'day' ? zonedMs(date, 20) : zonedMs(addDays(date, 1), 8));

async function disciplineInsights(year: number, month: number, names: Map<number, string>, now: Date): Promise<OperationsInsights['discipline']> {
  const [reported, assigned] = await Promise.all([
    Entry.aggregate<{ _id: { date: string; shift: 'day' | 'night'; brigade: number }; first: Date }>([
      { $match: { year, month, kind: { $in: ['raw_use', 'product_out'] }, brigade: { $in: [...BRIGADE_NUMBERS] } } },
      { $group: { _id: { date: '$date', shift: '$shift', brigade: '$brigade' }, first: { $min: '$createdAt' } } },
    ]),
    ShiftAssignment.find({ date: { $gte: monthStart(year, month), $lte: monthEnd(year, month) } }).lean(),
  ]);
  const done = new Set(reported.map((r) => `${r._id.date}|${r._id.shift}|${r._id.brigade}`));
  const missing: MissingReport[] = assigned
    .filter((a) => shiftEndMs(a.date, a.shift) <= now.getTime() && !done.has(`${a.date}|${a.shift}|${a.brigade}`))
    .map((a) => ({ date: a.date, shift: a.shift, brigade: a.brigade }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const brigades = BRIGADE_NUMBERS.map((number): DisciplineFigures => {
    const mine = reported.filter((r) => r._id.brigade === number);
    const delays = mine.map((r) => Math.max((new Date(r.first).getTime() - shiftEndMs(r._id.date, r._id.shift)) / 3_600_000, 0));
    const late = delays.filter((d) => d > LATE_AFTER_HOURS);
    return {
      number,
      name: names.get(number) ?? String(number),
      reports: mine.length,
      late: late.length,
      avgLateHours: late.length ? sum(late) / late.length : null,
      missing: missing.filter((m) => m.brigade === number).length,
    };
  });
  return { brigades, missing: missing.slice(0, MISSING_LIST) };
}

async function spareInsights(year: number, month: number, today: string): Promise<OperationsInsights['spares']> {
  const since = addDays(today, -SPARE_WINDOW_DAYS);
  const [items, monthOut, balances, recentOut] = await Promise.all([
    SpareItem.find({ active: true }, { name: 1, unit: 1 }).lean(),
    SpareMove.aggregate<{ _id: unknown; qty: number; moves: number }>([
      { $match: { kind: 'out', date: { $gte: monthStart(year, month), $lte: monthEnd(year, month) } } },
      { $group: { _id: '$item', qty: { $sum: '$qty' }, moves: { $sum: 1 } } },
    ]),
    SpareMove.aggregate<{ _id: unknown; balance: number }>([{ $group: { _id: '$item', balance: { $sum: { $cond: [{ $eq: ['$kind', 'in'] }, '$qty', { $multiply: ['$qty', -1] }] } } } }]),
    SpareMove.aggregate<{ _id: unknown; qty: number }>([
      { $match: { kind: 'out', date: { $gte: since } } },
      { $group: { _id: '$item', qty: { $sum: '$qty' } } },
    ]),
  ]);
  const byId = new Map(items.map((i) => [String(i._id), i]));
  const balanceOf = new Map(balances.map((b) => [String(b._id), b.balance]));
  const recent = new Map(recentOut.map((r) => [String(r._id), r.qty]));
  const topUsed = monthOut
    .filter((r) => byId.has(String(r._id)))
    .map((r): SpareUse => ({ name: byId.get(String(r._id))!.name, unit: byId.get(String(r._id))!.unit, out: r.qty, moves: r.moves }))
    .sort((a, b) => b.out - a.out)
    .slice(0, SPARE_TOP);
  const low = items
    .map((item): SpareLow => {
      const monthlyUse = ((recent.get(String(item._id)) ?? 0) / SPARE_WINDOW_DAYS) * DAYS_PER_MONTH;
      const balance = balanceOf.get(String(item._id)) ?? 0;
      return { name: item.name, unit: item.unit, balance, monthlyUse, monthsLeft: monthlyUse > 0 ? Math.max(balance, 0) / monthlyUse : null };
    })
    .filter((s) => s.monthlyUse > 0 && (s.monthsLeft ?? Infinity) < 1)
    .sort((a, b) => (a.monthsLeft ?? 0) - (b.monthsLeft ?? 0))
    .slice(0, SPARE_TOP);
  return { topUsed, low };
}

export async function operationsInsights(year: number, month: number, now: Date): Promise<OperationsInsights> {
  const today = localClock(now, config.timeZone).date;
  const settings = await getSettings();
  const names = new Map(withCoreBrigades(settings).brigades.map((b) => [b.number as number, b.name]));
  const [sales, unsold, attendance, discipline, spares] = await Promise.all([
    salesInsights(year, month),
    unsoldStock(year, month, today),
    attendanceInsights(year, month, names),
    disciplineInsights(year, month, names, now),
    spareInsights(year, month, today),
  ]);
  return { sales, unsold, attendance, discipline, spares };
}
