import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import type { AttendancePrintDto } from '@/lib/types';
import type { AttendanceFilter } from './api';

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const params = (filter: AttendanceFilter): Record<string, number> => ({ year: filter.year, month: filter.month, brigade: filter.brigade });

/** Downloads the brigade's sheet of the chosen month as a print-ready .xlsx. */
export function downloadAttendanceSheet(filter: AttendanceFilter): Promise<void> {
  const query = new URLSearchParams(Object.entries(params(filter)).map(([k, v]) => [k, String(v)])).toString();
  const month = String(filter.month).padStart(2, '0');
  return downloadFile(`/attendance/export?${query}`, `Tabel_${filter.brigade}-brigada_${filter.year}-${month}.xlsx`);
}

/** Print page laid out like the Excel file: A4 landscape, a row per worker, signature lines at the end. */
const PAY_HEADERS = ['Асос. иш соати', 'Тунги иш соати', 'Қўш. иш соати', 'Тун. қўш. иш соати', '1 соатлик иш ҳақи', 'Асос иш ҳақи', 'Тунги устама', 'Қўшимча ҳақ', 'Жами'];
const SUMMARY_LABELS = ['Ойлик фонд', 'Жами тўланадиган пул', 'Қўшимча тўланадиган ҳақ', 'Ойлик фонд ҳисобидан'];

const money = (value: number): string => formatNumber(value, 0);
const hoursText = (value: number): string => (value === 0 ? '' : formatNumber(value, 2));

type PayRow = NonNullable<AttendancePrintDto['rows'][number]['pay']>;

/** The nine pay cells of a worker's row; the last five are amounts of money. */
function payCells(pay: PayRow): string {
  const hourCells = [pay.baseHours, pay.nightHours, pay.overtimeHours, pay.nightOvertimeHours].map((v) => `<td class="c">${hoursText(v)}</td>`);
  const moneyCells = [pay.rate, pay.basePay, pay.nightPay, pay.overtimePay, pay.total].map((v) => `<td class="r b">${v === 0 ? '' : money(v)}</td>`);
  return [...hourCells, ...moneyCells].join('');
}

/** The approval block, the pay title, and the fund lines of the pay sheet; empty for readers who may not see wages. */
function payBlocks(pay: NonNullable<AttendancePrintDto['pay']>): { top: string; bottom: string } {
  const { fund, total, extra, fromFund } = pay.summary;
  const lines = [fund, total, extra, fromFund].map((v, i) => `<tr><td>${SUMMARY_LABELS[i]}</td><td class="r b">${money(v)}</td></tr>`).join('');
  return {
    top: `<div class="approve">${pay.approval.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div><h1>${escapeHtml(pay.title)}<br>ТАБЕЛИ</h1>`,
    bottom: `<table class="fund">${lines}</table>`,
  };
}

export function attendanceSheetHtml(sheet: AttendancePrintDto): string {
  const title = escapeHtml(sheet.title);
  const pay = sheet.pay;
  const days = Array.from({ length: sheet.days }, (_, i) => i + 1);
  const payHead = pay ? PAY_HEADERS.map((h) => `<th>${h}</th>`).join('') : '';
  const head = `<tr class="head"><th>№</th><th>Ф.И.О.</th><th>Лавозими</th>${days.map((d) => `<th class="d">${d}</th>`).join('')}<th>Иш куни</th><th>Жами соат</th><th>Тунги смена</th><th>Келмади</th><th>Жавоб</th>${payHead}</tr>`;
  const rows = sheet.rows
    .map(
      (r) =>
        `<tr><td class="c">${r.number}</td><td class="l">${escapeHtml(r.fullName)}</td><td class="l">${escapeHtml(r.position)}</td>${r.cells.map((c) => `<td class="c">${escapeHtml(c)}</td>`).join('')}<td class="c b">${r.days}</td><td class="c b">${r.hours}</td><td class="c b">${r.nightDays}</td><td class="c b">${r.absent || ''}</td><td class="c b">${r.leave || ''}</td>${pay && r.pay ? payCells(r.pay) : ''}</tr>`,
    )
    .join('');
  const blocks = pay ? payBlocks(pay) : { top: `<h1>${title}</h1>`, bottom: '' };
  const signatures = sheet.signatures.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: 'Times New Roman', serif; margin: 0; font-size: 9pt; }
h1 { font-size: 13pt; text-align: center; margin: 0 0 8px; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #000; padding: 2px 3px; white-space: nowrap; }
th { background: #ff0; text-align: center; white-space: normal; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
th.d { padding: 2px 1px; }
td.c { text-align: center; }
td.l { text-align: left; }
td.b { font-weight: bold; }
td.r { text-align: right; }
.approve { margin-left: auto; width: 34%; font-weight: bold; font-size: 10pt; }
.approve p { margin: 1px 0; }
table.fund { width: auto; margin-top: 10px; }
table.fund td { font-weight: bold; font-size: 10pt; padding: 3px 8px; }
tr { page-break-inside: avoid; }
thead { display: table-header-group; }
.legend { margin-top: 6px; font-size: 8pt; font-style: italic; }
.sign { margin-top: 22px; font-weight: bold; font-size: 10pt; page-break-inside: avoid; }
.sign p { margin: 16px 0; }
</style></head><body>
${blocks.top}
<table><thead>${head}</thead><tbody>${rows}</tbody></table>
<div class="legend">${escapeHtml(sheet.legend)}</div>${blocks.bottom}
<div class="sign">${signatures}</div></body></html>`;
}

/**
 * Opens a print window and prints the chosen sheet. The window opens before the data arrives so the click still
 * counts as a user gesture; false means the browser blocked it.
 */
export async function printAttendanceSheet(filter: AttendanceFilter): Promise<boolean> {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    const sheet = await api.get<AttendancePrintDto>('/attendance/sheet', params(filter));
    win.document.open();
    win.document.write(attendanceSheetHtml(sheet));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 200);
    return true;
  } catch (error) {
    win.close();
    throw error;
  }
}
