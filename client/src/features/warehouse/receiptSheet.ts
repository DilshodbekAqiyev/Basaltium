import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import type { ReceiptSheetDto, ReceiptSheetRowDto, ReceiptSheetSectionDto, ReceiptSheetTotalsDto } from '@/lib/types';
import type { ReceiptFilter } from './receiptsApi';

const qty = (value: number): string => formatNumber(value, 2, 2);

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

function params(filter: ReceiptFilter): Record<string, string> {
  return { from: filter.from, to: filter.to, ...(filter.item ? { item: filter.item } : {}), ...(filter.supplier ? { supplier: filter.supplier } : {}) };
}

/** Downloads the receipts of the chosen period (and filters) as a print-ready .xlsx. */
export function downloadReceiptSheet(filter: ReceiptFilter): Promise<void> {
  const query = new URLSearchParams(params(filter)).toString();
  return downloadFile(`/receipts/export?${query}`, `Xom_ashyo_kirim_${filter.from}_${filter.to}.xlsx`);
}

function rowHtml(section: ReceiptSheetSectionDto, row: ReceiptSheetRowDto): string {
  return `<tr><td class="c">${row.number}</td><td class="c">${row.date}</td><td class="l">${escapeHtml(section.name)}</td><td class="num">${qty(row.invoiceQty)}</td><td class="num">${qty(row.acceptedQty)}</td><td class="num">${qty(row.diff)}</td><td class="l">${escapeHtml(row.supplier)}</td><td class="c">${row.wagons ?? ''}</td><td class="l">${escapeHtml(row.note)}</td></tr>`;
}

function totalsHtml(label: string, t: ReceiptSheetTotalsDto): string {
  return `<tr class="sub"><td></td><td></td><td class="l">${label}</td><td class="num">${qty(t.invoiceQty)}</td><td class="num">${qty(t.acceptedQty)}</td><td class="num">${qty(t.diff)}</td><td></td><td class="c">${t.wagons || ''}</td><td></td></tr>`;
}

const HEAD = '<thead><tr><th>№</th><th>Сана</th><th>МАХСУЛОТ НОМИ</th><th>Кирим хати бўйича</th><th>Кабул қилиб олингани</th><th>Фарқ +/-</th><th>Корхона номи</th><th>ВАГОН</th><th>Изоҳ</th></tr></thead>';
const COLGROUP =
  '<colgroup><col style="width:30px"><col style="width:74px"><col><col style="width:96px"><col style="width:104px"><col style="width:76px"><col style="width:150px"><col style="width:52px"><col style="width:140px"></colgroup>';

/** Print page laid out like the Excel file: A4 landscape, a table per material, signature lines at the end. */
export function receiptSheetHtml(sheet: ReceiptSheetDto): string {
  const title = escapeHtml(sheet.title);
  const tables = sheet.sections
    .map((s) => `<table>${COLGROUP}${HEAD}<tbody>${s.rows.map((r) => rowHtml(s, r)).join('')}${totalsHtml('ЖАМИ:', s.totals)}</tbody></table>`)
    .join('');
  const grand = sheet.grandTotals ? `<table class="grand">${COLGROUP}<tbody>${totalsHtml('УМУМИЙ ЖАМИ:', sheet.grandTotals)}</tbody></table>` : '';
  const filters = sheet.filters.map((f) => `<p>${escapeHtml(f)}</p>`).join('');
  const signatures = sheet.signatures.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4 landscape; margin: 12mm; }
body { font-family: 'Times New Roman', serif; margin: 0; font-size: 10.5pt; }
h1 { font-size: 14pt; text-align: center; margin: 0 0 6px; }
.filters p { margin: 2px 0; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; margin-top: 12px; }
.grand { margin-top: 0; }
th, td { border: 1px solid #000; padding: 3px 5px; word-wrap: break-word; }
th { background: #ff0; text-align: center; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
td.c { text-align: center; }
td.l { text-align: left; }
td.num { text-align: right; white-space: nowrap; }
tr.sub td { background: #ff0; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
tr { page-break-inside: avoid; }
thead { display: table-header-group; }
.sign { margin-top: 28px; font-weight: bold; page-break-inside: avoid; }
.sign p { margin: 18px 0; }
</style></head><body>
<h1>${title}</h1><div class="filters">${filters}</div>
${tables}${grand}
<div class="sign">${signatures}</div></body></html>`;
}

/**
 * Opens a print window and prints the receipts of the chosen period. The window opens before the data arrives
 * so the click still counts as a user gesture; false means the browser blocked it.
 */
export async function printReceiptSheet(filter: ReceiptFilter): Promise<boolean> {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    const sheet = await api.get<ReceiptSheetDto>('/receipts/sheet', params(filter));
    win.document.open();
    win.document.write(receiptSheetHtml(sheet));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 200);
    return true;
  } catch (error) {
    win.close();
    throw error;
  }
}
