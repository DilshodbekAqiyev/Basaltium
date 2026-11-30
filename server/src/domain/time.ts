import type { BrigadeNumber, Shift } from './types.js';

export const DAY_SHIFT_START_HOUR = 8;
export const NIGHT_SHIFT_START_HOUR = 20;

export interface LocalClock {
  date: string; // YYYY-MM-DD in the factory time zone
  hour: number;
  minute: number;
}

export interface ShiftRef {
  date: string;
  shift: Shift;
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function parseIsoDate(date: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Noto'g'ri sana: ${date}`);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`Noto'g'ri sana: ${date}`);
  }
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: string, delta: number): string {
  const { year, month, day } = parseIsoDate(date);
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return isoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function diffDays(from: string, to: string): number {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
}

export function localClock(now: Date, timeZone: string): LocalClock {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')),
    minute: Number(get('minute')),
  };
}

/** The shift running at `now`: before 08:00 it is still the previous date's night shift. */
export function currentShift(now: Date, timeZone: string): ShiftRef {
  const clock = localClock(now, timeZone);
  if (clock.hour < DAY_SHIFT_START_HOUR) return { date: addDays(clock.date, -1), shift: 'night' };
  if (clock.hour < NIGHT_SHIFT_START_HOUR) return { date: clock.date, shift: 'day' };
  return { date: clock.date, shift: 'night' };
}

/** Ordering key so shifts compare chronologically (day before night on the same date). */
export function shiftKey(ref: ShiftRef): string {
  return `${ref.date}|${ref.shift === 'day' ? 0 : 1}`;
}

export function isShiftAfter(a: ShiftRef, b: ShiftRef): boolean {
  return shiftKey(a) > shiftKey(b);
}

export const ROTATION_PATTERNS = {
  /** 2 day shifts, 2 night shifts, 4 days off — 8-day cycle. */
  '2-2-4': { cycle: ['day', 'day', 'night', 'night', null, null, null, null], phaseStep: 2 },
  /** 1 day shift, 1 night shift, 2 days off — 4-day cycle. */
  '1-1-2': { cycle: ['day', 'night', null, null], phaseStep: 1 },
} as const satisfies Record<string, { cycle: readonly (Shift | null)[]; phaseStep: number }>;

export type RotationPattern = keyof typeof ROTATION_PATTERNS;

export interface Assignment {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
}

/**
 * Generates a rotating schedule. `order[p]` starts the cycle on `anchorDate` with phase p*phaseStep,
 * which guarantees exactly one brigade per shift on every date.
 */
export function generateRotation(
  pattern: RotationPattern,
  anchorDate: string,
  order: readonly BrigadeNumber[],
  dates: readonly string[],
): Assignment[] {
  const { cycle, phaseStep } = ROTATION_PATTERNS[pattern];
  const length = cycle.length;
  const result: Assignment[] = [];
  for (const date of dates) {
    const diff = diffDays(anchorDate, date);
    order.forEach((brigade, p) => {
      const index = (((diff - p * phaseStep) % length) + length) % length;
      const shift = cycle[index];
      if (shift) result.push({ date, shift, brigade });
    });
  }
  return result;
}
