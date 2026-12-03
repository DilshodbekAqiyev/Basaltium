import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import type { Shift, ShiftSheetDto, ShiftSheetRaw } from '@/lib/types';

export interface ShiftSheetRef {
  date: string;
  shift: Shift;
  brigade: number;
}

const query = (ref: ShiftSheetRef): string => new URLSearchParams({ date: ref.date, shift: ref.shift, brigade: String(ref.brigade) }).toString();

/** Downloads the shift's sheets (handover and shift chief's report) as a print-ready .xlsx. */
export function downloadShiftSheet(ref: ShiftSheetRef): Promise<void> {
  return downloadFile(`/shift-reports/sheet/export?${query(ref)}`, `Smena_${ref.date}_${ref.shift === 'day' ? 'kunduzgi' : 'kechki'}_${ref.brigade}-brigada.xlsx`);
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const num = (value: number | null, decimals: number): string => (value === null ? '' : formatNumber(value, decimals, decimals));

function productRows(sheet: ShiftSheetDto): string {
  return sheet.products
    .map(
      (p) =>
        `<tr><td class="c">${p.number}</td><td class="l">${escapeHtml(p.name)}</td><td class="c">${p.perPack}</td><td class="num">${num(p.packs, 0)}</td><td class="num">${num(p.m2, 2)}</td><td class="num">${num(p.m3, 3)}</td><td class="num">${num(p.kg, 2)}</td></tr>`,
    )
    .join('');
}

/** Raw materials written under the products: name, unit and quantity in the last column, outside the totals. */
function extraRows(sheet: ShiftSheetDto): string {
  return sheet.extras
    .map((e) => `<tr><td>&nbsp;</td><td class="c">${escapeHtml(e.name)}</td><td class="c">${escapeHtml(e.unit)}</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td class="num">${num(e.amount, 2)}</td></tr>`)
    .join('');
}

function totalCells(sheet: ShiftSheetDto): string {
  const total = sheet.totals;
  return `<td class="num">${num(total.packs, 0)}</td><td class="num">${num(total.m2, 2)}</td><td class="num">${num(total.m3, 3)}</td><td class="num">${num(total.kg, 2)}</td>`;
}

function handoverCopy(sheet: ShiftSheetDto): string {
  const signatures = sheet.handoverSignatures.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  return `<div class="copy"><h2>${escapeHtml(sheet.handoverTitle)}</h2>
<table><colgroup><col style="width:5%"><col><col style="width:13%"><col style="width:12%"><col style="width:13%"><col style="width:12%"><col style="width:14%"></colgroup>
<thead><tr><th rowspan="2">Т/р</th><th rowspan="2">Махсулот маркаси ва ўлчами</th><th colspan="5">Миқдори</th></tr>
<tr><th>Пачка ичи (дона)</th><th>Пачка сони</th><th>м2</th><th>м3</th><th>кг</th></tr></thead>
<tbody>${productRows(sheet)}<tr class="tot"><td colspan="3" class="r">ЖАМИ:</td>${totalCells(sheet)}</tr></tbody></table>
<div class="sign">${signatures}</div></div>`;
}

function rawRowHtml(row: ShiftSheetRaw): string {
  const sub = row.kind === 'subtotal';
  const span = row.normSpan > 1 ? ` rowspan="${row.normSpan}"` : '';
  const norm = row.normSpan === 0 ? '' : `<td class="c"${span}>${num(row.norm, 2)}</td>`;
  return `<tr class="${sub ? 'tot' : ''}"><td class="c">${row.number ?? ''}</td><td class="${sub ? 'r' : 'l'}">${escapeHtml(row.name)}</td><td class="c">${escapeHtml(row.unit)}</td>${norm}<td class="num">${num(row.perTon, 2)}</td><td class="num b">${num(row.amount, 2)}</td></tr>`;
}

const blankRow = (cells: number, lastClass = ''): string =>
  `<tr>${'<td>&nbsp;</td>'.repeat(cells - 1)}<td class="${lastClass}">&nbsp;</td></tr>`;

/** Empty product rows kept between the product-side raw materials and the products' total row. */
const EXTRAS_GAP = 4;

function chiefPage(sheet: ShiftSheetDto): string {
  const signatures = sheet.chiefSignatures.map((s) => `<p>${escapeHtml(s)}</p>`).join('');
  // Both blocks run to the same last row; the shorter one is padded with empty ruled rows.
  const extraCount = sheet.extras.length;
  const rows = Math.max(sheet.raws.length, sheet.products.length + extraCount + EXTRAS_GAP + 1);
  const rawBody = sheet.raws.map(rawRowHtml).join('') + blankRow(6, 'b').repeat(rows - sheet.raws.length);
  const productBody = productRows(sheet) + blankRow(7).repeat(rows - 1 - EXTRAS_GAP - extraCount - sheet.products.length) + extraRows(sheet) + blankRow(7).repeat(EXTRAS_GAP);
  return `<div class="chief"><p class="approve">${escapeHtml(sheet.approverLine.trim())}  ${escapeHtml(sheet.approveWord)}</p><h2 class="big">${escapeHtml(sheet.chiefTitle)}</h2>
<div class="two">
<table><thead><tr><th>№</th><th>Номи</th><th class="rot">Ўлчови</th><th>1тн у-н Норма</th><th>1-тн у-н Сарф</th><th>Миқдори</th></tr></thead><tbody>${rawBody}</tbody></table>
<table><thead><tr><th>№</th><th>Ишлаб чикарилган махсулот номи</th><th>пачка ичи (дона)</th><th>пачка</th><th>м2</th><th>м3</th><th>кг</th></tr></thead>
<tbody>${productBody}<tr class="tot"><td colspan="3" class="c">МАХСУЛОТЛАР ЖАМИ:</td>${totalCells(sheet)}</tr></tbody></table>
</div><p class="tons">Жами ишлаб чиқарилган махсулот: ${num(sheet.totals.tons, 3)} тонна</p><div class="sign grid">${signatures}</div></div>`;
}

/** Print pages laid out like the Excel file: the handover (two copies, A4 portrait) and the chief's report (A4 landscape). */
export function shiftSheetHtml(sheet: ShiftSheetDto): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(sheet.handoverTitle)}</title><style>
@page handover { size: A4 portrait; margin: 12mm; }
@page chief { size: A4 landscape; margin: 12mm; }
body { font-family: Calibri, Arial, sans-serif; margin: 0; font-size: 10.5pt; }
.handover { page: handover; page-break-after: always; }
.chief { page: chief; }
.copy { margin-bottom: 18px; }
h2 { font-size: 11pt; margin: 0 0 6px; }
h2.big { font-size: 15pt; text-align: center; margin: 4px 0 10px; }
.approve { text-align: right; font-weight: bold; font-size: 13pt; margin: 0; }
table { border-collapse: collapse; width: 100%; table-layout: auto; }
.two { display: flex; gap: 14px; align-items: flex-start; }
.two table:first-child { flex: 1.1; }
.two table:last-child { flex: 1; }
th, td { border: 1px solid #000; padding: 3px 5px; }
th { text-align: center; }
td.c { text-align: center; }
td.l { text-align: left; }
td.r { text-align: right; }
td.num { text-align: right; }
td.b { font-weight: bold; }
tr.tot td { font-weight: bold; }
th.rot { writing-mode: vertical-rl; transform: rotate(180deg); }
table td, table th, h2.big { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h2.big { background: #fff2cc; padding: 6px; }
.two tr:not(.tot) td.b { background: #fff2cc; }
.two table:last-child tbody tr:not(.tot) td:not(:first-child) { background: #fff2cc; }
.tons { border: 1px solid #000; text-align: center; font-weight: bold; font-size: 12pt; margin: 6px 0 0; padding: 4px; }
.sign { margin-top: 10px; font-weight: bold; }
.sign p { margin: 8px 0; }
.sign.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 20px; text-align: center; }
</style></head><body>
<div class="handover">${handoverCopy(sheet)}${handoverCopy(sheet)}</div>
${chiefPage(sheet)}</body></html>`;
}

/**
 * Opens a print window and prints the shift's sheets. The window opens before the data arrives so the
 * click still counts as a user gesture; false means the browser blocked it.
 */
export async function printShiftSheet(ref: ShiftSheetRef): Promise<boolean> {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    const sheet = await api.get<ShiftSheetDto>('/shift-reports/sheet', { date: ref.date, shift: ref.shift, brigade: ref.brigade });
    win.document.open();
    win.document.write(shiftSheetHtml(sheet));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 200);
    return true;
  } catch (error) {
    win.close();
    throw error;
  }
}
