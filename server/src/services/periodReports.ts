// The administrators' Excel reports: yesterday's sales, finished-goods stock and attendance every morning, and the whole of
// last month on the first day of the next one. Built from the same ledgers the app shows, then sent to their Telegram.
import { config } from '../config.js';
import { addDays, daysInMonth, localClock, parseIsoDate } from '../domain/time.js';
import { buildPeriodReport, type AttendanceLine } from '../export/periodReport.js';
import { AttendanceMark, AttendanceWorker } from '../models/Attendance.js';
import { Sale } from '../models/Sale.js';
import { ReminderLog } from '../models/Telegram.js';
import { deliverFileToAdmins } from './notifications.js';
import { viewsOf, type SaleView } from './sales.js';
import { finishedGoodsRange } from './stock.js';
import { telegramEnabled } from './telegram.js';

export interface BuiltReport {
  fileName: string;
  caption: string;
  buffer: Buffer;
}

const displayDate = (iso: string): string => iso.split('-').reverse().join('.');
const pad = (n: number): string => String(n).padStart(2, '0');
const fmt = (value: number, digits = 0): string => value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).replace(/,/g, ' ');
const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

const EMPTY_DAYS = { day: 0, night: 0, absent: 0, leave: 0 };

/** Every worker on the sheet with the mark of one day, or the counts of a month's marks. */
async function attendanceOf(range: { from: string; to: string }, kind: 'day' | 'month'): Promise<AttendanceLine[]> {
  const marks = await AttendanceMark.find({ date: { $gte: range.from, $lte: range.to } }).lean();
  const markedIds = [...new Set(marks.map((m) => String(m.worker)))];
  // A removed worker stays in a month's report while he has marks in it.
  const workers = await AttendanceWorker.find({ $or: [{ active: true }, { _id: { $in: markedIds } }] }).sort({ brigade: 1, order: 1, fullName: 1 }).lean();
  return workers.map((worker): AttendanceLine => {
    const mine = marks.filter((m) => String(m.worker) === String(worker._id));
    const days = { ...EMPTY_DAYS };
    for (const mark of mine) days[mark.status] += 1;
    return {
      brigade: worker.brigade,
      fullName: worker.fullName,
      position: worker.position ?? '',
      mark: kind === 'day' ? (mine[0]?.status ?? '') : '',
      days,
      hours: sum(mine.map((m) => m.hours ?? 0)),
    };
  });
}

function salesCaption(sales: SaleView[]): string {
  return sales.length === 0 ? "Sotuv: bo'lmadi" : `Sotuv: ${sales.length} ta nakladnoy, ${fmt(sum(sales.map((s) => s.totals.packs)))} pachka, ${fmt(sum(sales.map((s) => s.totals.tons)), 1)} t`;
}

export async function buildDailyReport(date: string): Promise<BuiltReport> {
  const { year, month, day } = parseIsoDate(date);
  const [sales, stock, attendance] = await Promise.all([
    Sale.find({ date, status: 'active' }).sort({ seq: 1 }).lean().then(viewsOf),
    finishedGoodsRange(year, month, day, day),
    attendanceOf({ from: date, to: date }, 'day'),
  ]);
  const title = `Kunlik hisobot · ${displayDate(date)}`;
  const buffer = await buildPeriodReport({ title, kind: 'day', sales, stock, attendance });
  const caption = `📊 ${title}\n${salesCaption(sales)}\nOmborda: ${fmt(stock.totals.balance)} pachka (${fmt(stock.totals.tons, 1)} t)`;
  return { fileName: `kunlik_hisobot_${date}.xlsx`, caption, buffer };
}

export async function buildMonthlyReport(year: number, month: number): Promise<BuiltReport> {
  const prefix = `${year}-${pad(month)}`;
  const last = daysInMonth(year, month);
  const [sales, stock, attendance] = await Promise.all([
    Sale.find({ year, month, status: 'active' }).sort({ seq: 1 }).lean().then(viewsOf),
    finishedGoodsRange(year, month, 1, last),
    attendanceOf({ from: `${prefix}-01`, to: `${prefix}-${pad(last)}` }, 'month'),
  ]);
  const title = `Oylik hisobot · ${pad(month)}.${year}`;
  const buffer = await buildPeriodReport({ title, kind: 'month', sales, stock, attendance });
  const caption = `📊 ${title}\n${salesCaption(sales)}\nIshlab chiqarildi: ${fmt(stock.totals.produced)} pachka\nOy oxiriga omborda: ${fmt(stock.totals.balance)} pachka (${fmt(stock.totals.tons, 1)} t)`;
  return { fileName: `oylik_hisobot_${prefix}.xlsx`, caption, buffer };
}

async function claim(key: string): Promise<boolean> {
  const result = await ReminderLog.updateOne({ key }, { $setOnInsert: { key } }, { upsert: true });
  return result.upsertedCount > 0;
}

export interface ScheduledReportsResult {
  date: string;
  daily: boolean;
  monthly: boolean;
  skipped: 'disabled' | null;
}

/**
 * Sends yesterday's workbook to the administrators and, on the first day of a month, the one of the month that just ended.
 * Each is claimed first, so a repeated cron run does not send it twice; `force` (the administrator's own test) skips the claims
 * and sends the month in progress instead.
 */
export async function sendScheduledReports(now: Date = new Date(), force = false): Promise<ScheduledReportsResult> {
  const today = localClock(now, config.timeZone).date;
  const date = addDays(today, -1);
  if (!telegramEnabled() && !force) return { date, daily: false, monthly: false, skipped: 'disabled' };

  let daily = false;
  if (force || (await claim(`report|daily|${date}`))) {
    const report = await buildDailyReport(date);
    daily = (await deliverFileToAdmins(report.fileName, report.buffer, report.caption)) > 0;
  }

  // Yesterday's month: on the first day of a month that is the month that has just ended (in a test, the month so far).
  const target = parseIsoDate(date);
  const isFirstDay = parseIsoDate(today).day === 1;
  let monthly = false;
  if (force || (isFirstDay && (await claim(`report|monthly|${target.year}-${pad(target.month)}`)))) {
    const report = await buildMonthlyReport(target.year, target.month);
    monthly = (await deliverFileToAdmins(report.fileName, report.buffer, report.caption)) > 0;
  }
  return { date, daily, monthly, skipped: null };
}
