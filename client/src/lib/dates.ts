import { format, parseISO } from 'date-fns';
import { uz } from 'date-fns/locale/uz';

export interface YearMonth {
  year: number;
  month: number;
}

const pad = (n: number): string => String(n).padStart(2, '0');

export const MONTH_NAMES = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
] as const;

export const WEEKDAY_SHORT = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'] as const;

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

export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const index = ym.year * 12 + (ym.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function currentYearMonth(): YearMonth {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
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
  return `${day}-${MONTH_NAMES[month - 1].toLowerCase()}, ${year}`;
}

export function formatDateShort(date: string): string {
  const { month, day } = parseYmd(date);
  return `${pad(day)}.${pad(month)}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm', { locale: uz });
  } catch {
    return iso;
  }
}

export function formatTime(date: Date): string {
  return format(date, 'HH:mm:ss');
}

export function compareYmd(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
