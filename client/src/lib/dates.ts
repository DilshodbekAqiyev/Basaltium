import { parseISO } from 'date-fns';
import { labelList } from '@/i18n/lazy';
import { t, translateKey } from '@/i18n/store';

/** The plant runs on Tashkent time regardless of the browser's time zone. */
export const PLANT_TIME_ZONE = 'Asia/Tashkent';

export interface YearMonth {
  year: number;
  month: number;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** January..December and Monday..Sunday in the current language; they read the live text on every access. */
export const MONTH_NAMES = labelList('month', 12);

export const WEEKDAY_SHORT = labelList('weekday', 7);

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseYmd(date: string): { year: number; month: number; day: number } {
  const [y, m, d] = date.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function toYmd(date: Date): string {
  return isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function fromYmd(date: string): Date {
  const { year, month, day } = parseYmd(date);
  return new Date(year, month - 1, day);
}

/** 'YYYY-MM-DD' shifted by whole days (month and year borders handled by the calendar). */
export function addDaysYmd(date: string, delta: number): string {
  const shifted = fromYmd(date);
  shifted.setDate(shifted.getDate() + delta);
  return toYmd(shifted);
}

export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const index = ym.year * 12 + (ym.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const plantFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLANT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Calendar and clock parts of an instant, as seen in Tashkent. */
export function nowParts(date: Date = new Date()): DateParts {
  const parts: Record<string, number> = {};
  for (const part of plantFormatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour % 24,
    minute: parts.minute,
    second: parts.second,
  };
}

/** Today's date (YYYY-MM-DD) in Tashkent. */
export function todayYmd(date: Date = new Date()): string {
  const { year, month, day } = nowParts(date);
  return isoDate(year, month, day);
}

export function currentYearMonth(): YearMonth {
  const { year, month } = nowParts();
  return { year, month };
}

export function monthLabel(ym: YearMonth): string {
  return `${MONTH_NAMES[ym.month - 1]} ${ym.year}`;
}

/** Monday-based weekday index 0..6 of a YYYY-MM-DD date. */
export function weekdayIndex(date: string): number {
  return (fromYmd(date).getDay() + 6) % 7;
}

export function formatDateLong(date: string): string {
  const { year, month, day } = parseYmd(date);
  return t('date.long', { day, month: translateKey(`monthOf.${month}`), year });
}

export function formatDateShort(date: string): string {
  const { month, day } = parseYmd(date);
  return `${pad(day)}.${pad(month)}`;
}

function parseInstant(iso: string): Date | null {
  const date = parseISO(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** dd.MM.yyyy HH:mm in Tashkent time. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = parseInstant(iso);
  if (!date) return iso;
  const p = nowParts(date);
  return `${pad(p.day)}.${pad(p.month)}.${p.year} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** HH:mm in Tashkent time; falls back to the current time when `iso` is missing or invalid. */
export function formatClock(iso?: string | null): string {
  const date = iso ? parseInstant(iso) : null;
  const p = nowParts(date ?? new Date());
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** HH:mm:ss in Tashkent time. */
export function formatTime(date: Date): string {
  const p = nowParts(date);
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

export function compareYmd(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
