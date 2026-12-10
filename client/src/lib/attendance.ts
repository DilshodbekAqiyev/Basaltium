import { t } from '@/i18n/store';
import type { AttendanceCell, AttendanceStatus } from './types';

export const DEFAULT_SHIFT_HOURS = 12;

/** The labels are read at use time (getters), so they follow the current language. */
export const ATTENDANCE_OPTIONS: { status: AttendanceStatus; code: string; readonly label: string }[] = [
  { status: 'day', code: 'K', get label() { return t('attendance.day'); } },
  { status: 'night', code: 'T', get label() { return t('attendance.night'); } },
  { status: 'absent', code: 'Y', get label() { return t('attendance.absent'); } },
  { status: 'leave', code: 'J', get label() { return t('attendance.leave'); } },
];

export const ATTENDANCE_CODE: Record<AttendanceStatus, string> = { day: 'K', night: 'T', absent: 'Y', leave: 'J' };

/** Static class map so Tailwind keeps every status colour. */
const STYLES: Record<AttendanceStatus, string> = {
  day: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  night: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  absent: 'bg-red-500/15 text-red-700 dark:text-red-300',
  leave: 'bg-amber-500/20 text-amber-800 dark:text-amber-300',
};

export function attendanceStyle(status: AttendanceStatus): string {
  return STYLES[status];
}

export interface AttendanceTotals {
  days: number;
  nightDays: number;
  hours: number;
  absent: number;
  leave: number;
}

export function attendanceTotals(marks: Record<string, AttendanceCell>): AttendanceTotals {
  const totals: AttendanceTotals = { days: 0, nightDays: 0, hours: 0, absent: 0, leave: 0 };
  for (const cell of Object.values(marks)) {
    if (cell.status === 'day' || cell.status === 'night') {
      totals.days += 1;
      totals.hours += cell.hours;
      if (cell.status === 'night') totals.nightDays += 1;
    } else if (cell.status === 'absent') totals.absent += 1;
    else totals.leave += 1;
  }
  return totals;
}
