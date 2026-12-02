import { daysInMonth, isoDate, type YearMonth } from '@/lib/dates';
import { BRIGADE_NUMBERS, type ScheduleAssignment } from '@/lib/types';

/** Uzbek Cyrillic month names as written in the schedule title. */
const MONTHS_UZ_CYRILLIC = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

const DAY = 'Т';
const NIGHT = 'К';
const OFF = 'Д';

export function scheduleTitle(companyName: string, { year, month }: YearMonth): string {
  return `${companyName} ишлаб чиқариш бригадаларининг ${year} йил ${MONTHS_UZ_CYRILLIC[month - 1]} ойи иш графиги`;
}

function cellOf(assignments: ScheduleAssignment[], date: string, brigade: number): string {
  const worked = assignments.filter((a) => a.date === date && a.brigade === brigade);
  const day = worked.some((a) => a.shift === 'day');
  const night = worked.some((a) => a.shift === 'night');
  if (day && night) return `${DAY}${NIGHT}`;
  return day ? DAY : night ? NIGHT : OFF;
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Print-ready page for the schedule, laid out like the Excel file (landscape A4, one page). */
export function scheduleHtml(companyName: string, ym: YearMonth, assignments: ScheduleAssignment[], today: string): string {
  const dates = Array.from({ length: daysInMonth(ym.year, ym.month) }, (_, i) => isoDate(ym.year, ym.month, i + 1));
  const head = dates.map((d, i) => `<th class="${d === today ? 'today' : ''}">${i + 1}</th>`).join('');
  const rows = BRIGADE_NUMBERS.map((b) => {
    const cells = dates
      .map((d) => {
        const value = cellOf(assignments, d, b);
        return `<td class="${value === OFF ? 'off' : ''}">${value}</td>`;
      })
      .join('');
    return `<tr><th class="name">${b}- Бригада</th>${cells}</tr>`;
  }).join('');
  const title = escapeHtml(scheduleTitle(companyName, ym));
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4 landscape; margin: 12mm; }
body { font-family: 'Times New Roman', serif; margin: 0; }
h1 { font-size: 15pt; text-align: center; margin: 0 0 8px; padding: 8px; border: 1px solid #e03c3c; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border: 1px solid #e03c3c; text-align: center; padding: 8px 0; font-size: 12pt; }
th.name { width: 90px; font-size: 11pt; }
td { font-size: 13pt; }
td.off { color: #e03c3c; font-weight: bold; }
th.today { background: #5ba542; color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
p { font-size: 10pt; font-style: italic; margin: 6px 0 0; }
</style></head><body><h1>${title}</h1><table><thead><tr><th class="name"></th>${head}</tr></thead><tbody>${rows}</tbody></table>
<p>${DAY} — кундузги смена, ${NIGHT} — кечки смена, ${OFF} — дам олиш</p></body></html>`;
}

/** Opens the schedule in a new window and starts printing; false when the browser blocked the window. */
export function printSchedule(companyName: string, ym: YearMonth, assignments: ScheduleAssignment[], today: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(scheduleHtml(companyName, ym, assignments, today));
  win.document.close();
  win.focus();
  win.setTimeout(() => win.print(), 200);
  return true;
}
