import { api } from '@/lib/api';
import { MONTH_NAMES, type YearMonth } from '@/lib/dates';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import type { BrigadeProductRow, BrigadeProductSheetDto } from '@/lib/types';

/** Downloads one brigade's finished-products sheet as a print-ready .xlsx (two landscape pages). */
export function downloadBrigadeProduct({ year, month }: YearMonth, brigade: number): Promise<void> {
  return downloadFile(
    `/reports/${year}/${month}/brigade-product/export?brigade=${brigade}`,
    `Tayyor_mahsulot_${brigade}-brigada_${MONTH_NAMES[month - 1]}_${year}.xlsx`,
  );
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const num = (value: number | null, decimals: number): string => (value === null ? '' : formatNumber(value, decimals, decimals));

const rowClass = (row: BrigadeProductRow): string => (row.kind === 'item' ? '' : 'sub');

function leftRowHtml(row: BrigadeProductRow): string {
  if (row.kind !== 'item') {
    return `<tr class="sub"><td colspan="7" class="r">${escapeHtml(row.name)}</td>${quantityCells(row)}</tr>`;
  }
  const spec = [row.length, row.width, row.thickness, row.density, row.perPack].map((v) => `<td class="c">${num(v, 0)}</td>`).join('');
  return `<tr><td class="c">${row.number ?? ''}</td><td class="c">${escapeHtml(row.name)}</td>${spec}${quantityCells(row)}</tr>`;
}

function quantityCells(row: BrigadeProductRow): string {
  return `<td class="num">${num(row.packs, 0)}</td><td class="num">${num(row.tons, 2)}</td><td class="num">${num(row.m2, 2)}</td><td class="num">${num(row.m3, 2)}</td>`;
}

function rightRowHtml(row: BrigadeProductRow, columns: number): string {
  const label = row.kind === 'total' ? 'ХАММАСИ' : row.kind === 'subtotal' ? 'ЖАМИ' : (row.number ?? '');
  const cells = Array.from({ length: columns }, (_, i) => `<td class="num">${columns > 0 ? num(row.allocations[i] ?? 0, 2) : ''}</td>`).join('');
  return `<tr class="${rowClass(row)}"><td class="c">${label}</td>${cells}</tr>`;
}

/** Print pages laid out like the Excel file: the products on A4 landscape page 1, the raw material on page 2. */
export function brigadeProductHtml(sheet: BrigadeProductSheetDto): string {
  const title = escapeHtml(sheet.title);
  const lines = (items: string[]) => items.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  const columns = sheet.allocationNames.length;
  const top = (approver: string) =>
    `<div class="top"><h1>${title}</h1><div class="approve"><p>${escapeHtml(sheet.approveWord)}</p><p>${escapeHtml(approver)}</p></div></div>`;
  const names = (columns > 0 ? sheet.allocationNames : ['']).map((n) => `<th>${escapeHtml(n)}</th>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: 'Times New Roman', serif; margin: 0; font-size: 10.5pt; }
.page { page-break-after: always; }
.page:last-child { page-break-after: auto; }
.top { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 6px; background: #ff0; padding: 6px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.top h1 { font-size: 12pt; margin: 0; flex: 1; text-align: center; }
.approve { text-align: center; min-width: 250px; font-weight: bold; }
.approve p { margin: 2px 0; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border: 1px solid #000; padding: 3px 4px; }
th { background: #ff0; text-align: center; font-size: 9.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
td.c { text-align: center; }
td.r { text-align: right; }
td.num { text-align: right; }
tr.sub td { background: #ff0; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sign { margin-top: 14px; font-weight: bold; text-align: center; }
.sign p { margin: 6px 0; }
</style></head><body>
<div class="page">${top(sheet.approverLine)}
<table><colgroup><col style="width:4%"><col><col style="width:7%"><col style="width:6%"><col style="width:7%"><col style="width:7%"><col style="width:6%"><col style="width:9%"><col style="width:8%"><col style="width:11%"><col style="width:9%"></colgroup>
<thead><tr><th rowspan="2">№</th><th rowspan="2">МАХСУЛОТ НОМИ ВА ЎЛЧАМЛАРИ</th><th rowspan="2">узунлик</th><th rowspan="2">эни</th><th rowspan="2">қалинлик</th><th rowspan="2">зичлик</th><th colspan="5">МИҚДОРИ</th></tr>
<tr><th>пачка ичи</th><th>пачка</th><th>тн</th><th>м2</th><th>м3</th></tr></thead>
<tbody>${sheet.rows.map(leftRowHtml).join('')}</tbody></table>
<div class="sign">${lines(sheet.signaturesLeft)}</div></div>
<div class="page">${top(sheet.approverLineRight)}
<table><thead><tr><th style="width:10%">№</th>${names}</tr></thead>
<tbody>${sheet.rows.map((r) => rightRowHtml(r, columns)).join('')}</tbody></table>
<div class="sign">${lines(sheet.signaturesRight)}</div></div></body></html>`;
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
