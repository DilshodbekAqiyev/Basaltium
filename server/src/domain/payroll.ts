// Pay of one worker for one month, worked out from the attendance sheet the way the plant's paper pay sheet does it
// ("табел ИЧ"): base pay for every hour worked, a night surcharge on the night hours, and a premium for overtime.
// Pure functions only, so the route, the Excel file and the dashboard all agree.
import type { AttendanceStatus } from './types.js';

/** Hours of a full month the monthly fund is counted on (the plant's norm: 15 shifts of 12 hours). */
export const NORM_HOURS = 180;
/** Night hours paid with the surcharge for each night shift (the rest of the 12-hour shift is ordinary hours). */
export const NIGHT_HOURS_PER_SHIFT = 8;
/** Night surcharge: half of the hourly rate on top of the base pay. */
export const NIGHT_SURCHARGE = 0.5;
/** A night overtime hour is paid one and a half times the hourly rate. */
export const NIGHT_OVERTIME_MULTIPLIER = 1.5;

export interface PayMark {
  status: AttendanceStatus;
  hours: number;
}

/** What the brigadier's sheet and the pay sheet are built from: the marks of the month plus two manual inputs. */
export interface PayInput {
  /** Hourly rate in so'm (the "1 соатлик иш ҳақи" column). */
  rate: number;
  /** Overtime hours worked in the month (Қўш. иш соати), paid at the plain rate. */
  overtimeHours: number;
  /** Overtime hours worked at night (Тун. қўш. иш соати), paid at one and a half times the rate. */
  nightOvertimeHours: number;
}

export interface WorkerPay extends PayInput {
  baseHours: number;
  nightHours: number;
  basePay: number;
  nightPay: number;
  overtimePay: number;
  total: number;
  /** The worker's share of the monthly fund: rate times the norm hours. */
  fund: number;
}

export interface PaySummary {
  /** Ойлик фонд: what the month would cost if everybody worked the full norm. */
  fund: number;
  /** Жами тўланадиган пул: all pay of the month. */
  total: number;
  /** Қўшимча тўланадиган ҳақ: the night surcharge and the overtime on top of the base pay. */
  extra: number;
  /** Ойлик фонд ҳисобидан: the part paid from the fund, that is the base pay. */
  fromFund: number;
}

const money = (value: number): number => Math.round(value);

/** Hours worked on the day and night shifts of the month (a Т shift of fewer hours counts fewer night hours). */
export function workedHours(marks: Iterable<PayMark>): { baseHours: number; nightHours: number } {
  let baseHours = 0;
  let nightHours = 0;
  for (const mark of marks) {
    if (mark.status !== 'day' && mark.status !== 'night') continue;
    baseHours += mark.hours;
    if (mark.status === 'night') nightHours += Math.min(NIGHT_HOURS_PER_SHIFT, mark.hours);
  }
  return { baseHours, nightHours };
}

export function workerPay(marks: Iterable<PayMark>, input: PayInput): WorkerPay {
  const { baseHours, nightHours } = workedHours(marks);
  const { rate, overtimeHours, nightOvertimeHours } = input;
  const basePay = money(baseHours * rate);
  const nightPay = money(nightHours * rate * NIGHT_SURCHARGE);
  const overtimePay = money(overtimeHours * rate + nightOvertimeHours * rate * NIGHT_OVERTIME_MULTIPLIER);
  return {
    ...input,
    baseHours,
    nightHours,
    basePay,
    nightPay,
    overtimePay,
    total: basePay + nightPay + overtimePay,
    fund: money(rate * NORM_HOURS),
  };
}

export function summarizePay(list: readonly WorkerPay[]): PaySummary {
  const sum = (pick: (pay: WorkerPay) => number): number => list.reduce((acc, pay) => acc + pick(pay), 0);
  return {
    fund: sum((p) => p.fund),
    total: sum((p) => p.total),
    extra: sum((p) => p.nightPay + p.overtimePay),
    fromFund: sum((p) => p.basePay),
  };
}
