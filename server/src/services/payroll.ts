// Loads what the pay sheet needs from the database: the hourly rates, the overtime hours and the month's marks.
import { Types } from 'mongoose';
import { AttendanceExtra, AttendanceMark, AttendanceWorker } from '../models/Attendance.js';
import { daysInMonth, isoDate } from '../domain/time.js';
import { summarizePay, workerPay, type PayMark, type PaySummary, type WorkerPay } from '../domain/payroll.js';
import type { AttendanceStatus } from '../domain/types.js';

export interface WorkerExtra {
  overtimeHours: number;
  nightOvertimeHours: number;
}

/** The overtime hours typed in for the month, by worker id; a worker without a row has none. */
export async function loadExtras(year: number, month: number, workerIds: readonly string[]): Promise<Map<string, WorkerExtra>> {
  if (workerIds.length === 0) return new Map();
  const rows = await AttendanceExtra.find({ year, month, worker: { $in: workerIds.map((id) => new Types.ObjectId(id)) } }).lean();
  return new Map(rows.map((r) => [String(r.worker), { overtimeHours: r.overtimeHours ?? 0, nightOvertimeHours: r.nightOvertimeHours ?? 0 }]));
}

export function payOfWorker(rate: number | null | undefined, marks: Iterable<PayMark>, extra: WorkerExtra | undefined): WorkerPay {
  return workerPay(marks, {
    rate: rate ?? 0,
    overtimeHours: extra?.overtimeHours ?? 0,
    nightOvertimeHours: extra?.nightOvertimeHours ?? 0,
  });
}

export interface PayrollOverview extends PaySummary {
  brigades: ({ number: number; name: string; code: string } & PaySummary)[];
}

/** The month's fund and wages of the given brigades with their sum; the dashboard shows it to those who may see wages. */
export async function payrollOverview(year: number, month: number, brigades: readonly { number: number; name: string; code: string }[]): Promise<PayrollOverview> {
  const byBrigade = await paySummaryByBrigade(year, month, brigades.map((b) => b.number));
  const rows = brigades.map((b) => ({ ...b, ...(byBrigade.get(b.number) ?? { fund: 0, total: 0, extra: 0, fromFund: 0 }) }));
  const sum = (pick: (row: PaySummary) => number): number => rows.reduce((acc, row) => acc + pick(row), 0);
  return { fund: sum((r) => r.fund), total: sum((r) => r.total), extra: sum((r) => r.extra), fromFund: sum((r) => r.fromFund), brigades: rows };
}

/** The fund and the pay totals of each brigade for one month: the workers on its sheet, active ones and those with marks. */
export async function paySummaryByBrigade(year: number, month: number, brigades: readonly number[]): Promise<Map<number, PaySummary>> {
  const first = isoDate(year, month, 1);
  const last = isoDate(year, month, daysInMonth(year, month));
  const marks = await AttendanceMark.find({ brigade: { $in: [...brigades] }, date: { $gte: first, $lte: last } }).lean();
  const marksOf = new Map<string, PayMark[]>();
  for (const m of marks) {
    const list = marksOf.get(String(m.worker)) ?? [];
    list.push({ status: m.status as AttendanceStatus, hours: m.hours ?? 0 });
    marksOf.set(String(m.worker), list);
  }
  const marked = [...marksOf.keys()].map((id) => new Types.ObjectId(id));
  const workers = await AttendanceWorker.find({ brigade: { $in: [...brigades] }, $or: [{ active: true }, { _id: { $in: marked } }] }).lean();
  const extras = await loadExtras(year, month, workers.map((w) => String(w._id)));
  const byBrigade = new Map<number, WorkerPay[]>(brigades.map((b) => [b, []]));
  for (const w of workers) {
    byBrigade.get(w.brigade)?.push(payOfWorker(w.hourlyRate, marksOf.get(String(w._id)) ?? [], extras.get(String(w._id))));
  }
  return new Map([...byBrigade].map(([brigade, list]) => [brigade, summarizePay(list)]));
}
