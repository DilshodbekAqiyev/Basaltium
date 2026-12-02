import { api } from '@/lib/api';
import { MONTH_NAMES, type YearMonth } from '@/lib/dates';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import type { BrigadeProductRow, BrigadeProductSheetDto } from '@/lib/types';

/** Downloads one brigade's finished-products sheet as a print-ready .xlsx. */
export function downloadBrigadeProduct({ year, month }: YearMonth, brigade: number): Promise<void> {
  return downloadFile(
    `/reports/${year}/${month}/brigade-product/export?brigade=${brigade}`,
    `Tayyor_mahsulot_${brigade}-brigada_${MONTH_NAMES[month - 1]}_${year}.xlsx`,
  );
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const num = (value: number | null, decimals: number): string => (value === null ? '' : formatNumber(value, decimals, decimals));

function rowHtml(row: BrigadeProductRow): string {
  const item = row.kind === 'item';
  return `<tr class="${item ? '' : 'sub'}"><td class="c">${row.number ?? ''}</td><td class="${item ? 'l' : 'c'}">${escapeHtml(row.name)}</td><td class="c">${escapeHtml(row.size)}</td><td class="c">${num(row.density, 0)}</td><td class="c">${num(row.perPack, 0)}</td><td class="num">${num(row.packs, 0)}</td><td class="num">${num(row.tons, 3)}</td><td class="num">${num(row.m2, 2)}</td><td class="num">${num(row.m3, 3)}</td></tr>`;
}

/** Print page laid out like the Excel file: A4 portrait, one page. */
export function brigadeProductHtml(sheet: BrigadeProductSheetDto): string {
  const title = escapeHtml(sheet.title);
  const lines = (items: string[]) => items.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4 portrait; margin: 12mm; }
body { font-family: 'Times New Roman', serif; margin: 0; font-size: 11pt; }
.top { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
.top h1 { font-size: 12pt; margin: 0; flex: 1; }
.approve { text-align: center; min-width: 190px; font-weight: bold; }
.approve p { margin: 2px 0; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border: 1px solid #000; padding: 4px 6px; }
th { background: #ff0; text-align: center; font-size: 10pt; height: 40px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
td.c { text-align: center; }
td.l { text-align: left; }
td.num { text-align: right; }
tr.sub td { background: #ff0; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sign { display: flex; justify-content: space-between; margin-top: 14px; text-align: center; font-weight: bold; }
.sign div { flex: 1; }
.sign p { margin: 6px 0; }
</style></head><body>
<div class="top"><h1>${title}</h1><div class="approve"><p>${escapeHtml(sheet.approveWord)}</p><p>${escapeHtml(sheet.approverLine)}</p></div></div>
<table><colgroup><col style="width:30px"><col><col style="width:92px"><col style="width:48px"><col style="width:50px"><col style="width:56px"><col style="width:62px"><col style="width:62px"><col style="width:62px"></colgroup>
<thead><tr><th>№</th><th>МАҲСУЛОТ НОМИ</th><th>ЎЛЧАМИ (мм)</th><th>ЗИЧЛИК</th><th>ДОНА/ ПАЧКА</th><th>ПАЧКА</th><th>тн</th><th>м²</th><th>м³</th></tr></thead>
<tbody>${sheet.rows.map(rowHtml).join('')}</tbody></table>
<div class="sign"><div>${lines(sheet.signaturesLeft)}</div><div>${lines(sheet.signaturesRight)}</div></div></body></html>`;
}

/**
 * Opens a print window and prints the brigade's sheet. The window opens before the data arrives so the
 * click still counts as a user gesture; false means the browser blocked it.
 */
export async function printBrigadeProduct({ year, month }: YearMonth, brigade: number): Promise<boolean> {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    const sheet = await api.get<BrigadeProductSheetDto>(`/reports/${year}/${month}/brigade-product`, { brigade });
    win.document.open();
    win.document.write(brigadeProductHtml(sheet));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 200);
    return true;
  } catch (error) {
    win.close();
    throw error;
  }
}
