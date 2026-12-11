import type { SaleDto } from '@/lib/types';

/** The brand every product name starts with on the nakladnoy (the same rule as the server's Excel file). */
const PRODUCT_BRAND = 'BASALTIUM';
const productName = (name: string): string => (name.trim().toUpperCase().startsWith(PRODUCT_BRAND) ? name.trim() : `${PRODUCT_BRAND} ${name.trim()}`);

/** The template has six product rows; a longer sale grows the table (the sheet is scaled back onto one page). */
const MIN_LINE_ROWS = 6;
const SIGNATURE = 'Имзо: ____________';
/** A4 minus the 8 mm page margins: what one printed sheet can hold. */
const SHEET_HEIGHT_MM = 281;

const escapeHtml = (value: string | number | null | undefined): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** "2026-12-08" → "08.12.2026". */
function displayDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

const volume = (m3: number): string => m3.toFixed(3);
const money = (amount: number | null): string => (amount === null ? '' : Math.round(amount).toLocaleString('en-US').replace(/,/g, ' '));
const cell = (text: string, className = ''): string => `<td${className ? ` class="${className}"` : ''}>${text}</td>`;

const STYLE = `
@page { size: A4 portrait; margin: 8mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; color: #000; }
.sheet { width: 194mm; }
.copy { break-inside: avoid; }
.cut { border-top: 1px dashed #777; margin: 3mm 0; }
h1 { margin: 0 0 1.5mm; text-align: center; font-size: 12.5pt; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td, th { border: 1px solid #000; padding: 0.9mm 1.6mm; vertical-align: middle; overflow-wrap: anywhere; text-align: left; font-weight: normal; }
.head td { font-weight: bold; }
.fill { background: #f2f2f2; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.strong { font-weight: bold; font-size: 10.5pt; }
.bold { font-weight: bold; }
.c { text-align: center; }
.r { text-align: right; }
.items td, .items th { height: 6.2mm; }
.items th { text-align: center; font-weight: bold; background: #f2f2f2; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

/** One copy of the nakladnoy, laid out like the Excel file. */
function copyHtml(sale: SaleDto): string {
  const title = sale.status === 'cancelled' ? 'ТОВАР НАКЛАДНАЯ (ЮК ЖЎНАТИШ ҲУЖЖАТИ) — БЕКОР ҚИЛИНГАН' : 'ТОВАР НАКЛАДНАЯ (ЮК ЖЎНАТИШ ҲУЖЖАТИ)';

  const lineRows = Array.from({ length: Math.max(MIN_LINE_ROWS, sale.lines.length) }, (_, i) => {
    const line = sale.lines[i];
    return `<tr>${cell(String(i + 1), 'c')}${cell(line ? escapeHtml(productName(line.name)) : '', 'strong')}${cell('м.куб', 'c')}${cell(
      line ? `${escapeHtml(line.perPack)} ш` : '',
      'c',
    )}${cell(line ? volume(line.m3) : '', 'r')}${cell(line ? `${escapeHtml(line.packs)} п` : '', 'c')}${cell(line ? money(line.amount) : '', 'r')}</tr>`;
  }).join('');

  const cargoRows: [string, string][] = [
    ['Юк маълумотлари', 'Топширдим / Қабул қилдим'],
    [`Юк оғирлиги: ${sale.totals.tons.toFixed(2)} т`, 'Топширди (омборчи):'],
    [`Транспорт тури: ${escapeHtml(sale.transport)}`, `ФИШ: ${escapeHtml(sale.handedBy)}`],
    [`Автомашина рақами: ${escapeHtml(sale.vehicle)}`, SIGNATURE],
    [`ФИШ: ${escapeHtml(sale.driver)}`, 'Қабул қилди (олувчи):'],
    [`Tел: ${escapeHtml(sale.driverPhone)}`, `ФИШ: ${escapeHtml(sale.receiver)}`],
    [`Охрана: ${escapeHtml(sale.guard)}`, SIGNATURE],
  ];
  const cargo = cargoRows.map(([left, right], i) => `<tr>${cell(left, i === 0 ? 'fill strong' : 'strong')}${cell(right, i === 0 ? 'fill c' : 'bold')}</tr>`).join('');

  return `<section class="copy">
<h1>${title}</h1>
<table class="head"><colgroup><col style="width:50%"><col style="width:50%"></colgroup>
<tr>${cell(`Накладной ${escapeHtml(sale.number)}`)}${cell(`Сана: ${displayDate(sale.date)}`)}</tr>
<tr>${cell('Сотувчи (Жўнатувчи):', 'fill')}${cell('Олувчи (Харидор):', 'fill')}</tr>
<tr>${cell(`Корхона номи: ${escapeHtml(sale.sellerName)}`)}${cell(`Корхона: ${escapeHtml(sale.customer)}`)}</tr>
<tr>${cell(`Манзил: ${escapeHtml(sale.sellerAddress)}`, 'strong')}${cell(`Манзил: ${escapeHtml(sale.customerAddress)}`, 'strong')}</tr>
</table>
<table class="items"><colgroup><col style="width:5%"><col style="width:37%"><col style="width:11%"><col style="width:10%"><col style="width:12%"><col style="width:10%"><col style="width:15%"></colgroup>
<tr><th>№</th><th class="strong">Товар номи</th><th>Ўлчов бирлиги</th><th>Пачка ичи</th><th>Миқдори (м³)</th><th>Пачка сони</th><th>Жами сумма</th></tr>
${lineRows}
<tr><td class="fill r" colspan="3">Жами:</td><td class="fill"></td><td class="fill r">${volume(sale.totals.m3)}</td><td class="fill c">${escapeHtml(sale.totals.packs)} п</td><td class="fill r">${money(sale.totals.amount)}</td></tr>
</table>
<table class="cargo"><colgroup><col style="width:50%"><col style="width:50%"></colgroup>
${cargo}
</table>
</section>`;
}

/** Print-ready page: the seller's copy above the buyer's, a dashed cut line between them, both on one A4 sheet. */
export function nakladnoyHtml(sale: SaleDto): string {
  const copy = copyHtml(sale);
  return `<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>Накладной ${escapeHtml(sale.number)}</title><style>${STYLE}</style></head>
<body><div class="sheet" id="sheet">
${copy}
<div class="cut"></div>
${copy}
</div></body></html>`;
}

/** Shrinks the sheet when a long sale makes it taller than one page, so it always prints on a single A4 sheet. */
function fitToOnePage(doc: Document): void {
  const sheet = doc.getElementById('sheet');
  if (!sheet) return;
  const probe = doc.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;height:${SHEET_HEIGHT_MM}mm;width:1px`;
  doc.body.append(probe);
  const available = probe.offsetHeight;
  probe.remove();
  const needed = sheet.offsetHeight;
  if (needed > available && needed > 0) sheet.style.setProperty('zoom', String(available / needed));
}

/** Opens the nakladnoy in a new window and starts printing; false when the browser blocked the window. */
export function printNakladnoy(sale: SaleDto): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(nakladnoyHtml(sale));
  win.document.close();
  win.focus();
  win.setTimeout(() => {
    fitToOnePage(win.document);
    win.print();
  }, 200);
  return true;
}
