import { api } from '@/lib/api';
import { MONTH_NAMES, type YearMonth } from '@/lib/dates';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import type { BrigadeRawRow, BrigadeRawSheetDto, SheetValue } from '@/lib/types';

/** Downloads one brigade's raw-material sheet as a print-ready .xlsx. */
export function downloadBrigadeRaw({ year, month }: YearMonth, brigade: number): Promise<void> {
  return downloadFile(
    `/reports/${year}/${month}/brigade-raw/export?brigade=${brigade}`,
    `Xom_ashyo_${brigade}-brigada_${MONTH_NAMES[month - 1]}_${year}.xlsx`,
  );
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

function show(value: SheetValue, decimals: number): string {
  if (value === null) return '';
  return value === '-' ? '-' : formatNumber(value, decimals, decimals);
}

function rowHtml(row: BrigadeRawRow): string {
  const sub = row.kind === 'subtotal';
  const span = row.normSpan > 1 ? ` rowspan="${row.normSpan}"` : '';
  const norm = row.normSpan === 0 ? '' : `<td class="num"${span}>${show(row.norm, row.normDecimals)}</td>`;
  return `<tr class="${sub ? 'sub' : ''}"><td class="c">${row.number ?? ''}</td><td class="${sub ? 'c' : 'l'}">${escapeHtml(row.name)}</td><td class="c">${escapeHtml(row.unit)}</td>${norm}<td class="num">${show(row.perTon, 0)}</td><td class="num">${show(row.amount, 2)}</td></tr>`;
}

/** Print page laid out like the Excel file: A4 portrait, one page. */
export function brigadeRawHtml(sheet: BrigadeRawSheetDto): string {
  const title = escapeHtml(sheet.title);
  const signatures = sheet.signatures.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4 portrait; margin: 12mm; }
body { font-family: 'Times New Roman', serif; margin: 0; font-size: 11pt; }
.top { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
.top h1 { font-size: 12pt; margin: 0; flex: 1; }
.approve { text-align: center; min-width: 190px; }
.approve p { margin: 2px 0; }
.approve .w { font-weight: bold; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border: 1px solid #000; padding: 4px 6px; }
th { background: #ff0; text-align: center; font-size: 11pt; height: 44px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
td.c { text-align: center; }
td.l { text-align: left; }
td.num { text-align: right; vertical-align: middle; }
tr.sub td { background: #ff0; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sign { margin-top: 14px; text-align: center; font-weight: bold; }
.sign p { margin: 6px 0; }
</style></head><body>
<div class="top"><h1>${title}</h1><div class="approve"><p>${escapeHtml(sheet.approvalDate)}</p><p class="w">${escapeHtml(sheet.approveWord)}</p><p class="w">${escapeHtml(sheet.approverLine)}</p></div></div>
<table><colgroup><col style="width:34px"><col><col style="width:62px"><col style="width:84px"><col style="width:84px"><col style="width:112px"></colgroup>
<thead><tr><th>№</th><th>ХОМ АШЁ НОМИ</th><th>ЎЛЧОВ БИРЛИГИ</th><th>1 тн учун Норма</th><th>1 тн учун Сарф</th><th>МИҚДОРИ</th></tr></thead>
<tbody>${sheet.rows.map(rowHtml).join('')}</tbody></table>
<div class="sign">${signatures}</div></body></html>`;
}

/**
 * Opens a print window and prints the brigade's sheet. The window opens before the data arrives so the
 * click still counts as a user gesture; false means the browser blocked it.
 */
export async function printBrigadeRaw({ year, month }: YearMonth, brigade: number): Promise<boolean> {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    const sheet = await api.get<BrigadeRawSheetDto>(`/reports/${year}/${month}/brigade-raw`, { brigade });
    win.document.open();
    win.document.write(brigadeRawHtml(sheet));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 200);
    return true;
  } catch (error) {
    win.close();
    throw error;
  }
}
