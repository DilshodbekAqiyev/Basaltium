// Товар накладная as an Excel sheet in the layout of the plant's template: two identical copies (one for the seller, one
// for the buyer) stacked on a single A4 page.
import type ExcelJS from 'exceljs';
import { newWorkbook } from './excel.js';
import { nakladnoyProductName } from '../domain/sales.js';
import type { SaleView } from '../services/sales.js';

const FONT = 'Calibri';
const THIN = { style: 'thin' as const };
const BORDERS = { top: THIN, left: THIN, bottom: THIN, right: THIN };
/** № | Товар номи | Ўлчов бирлиги | Пачка ичи | Миқдори | Пачка сони | Жами сумма */
const WIDTHS = [4.5, 50, 12, 9.5, 11, 10.5, 17];
const LAST_COLUMN = WIDTHS.length;
/** The template has six product rows; a longer sale grows the table. */
const MIN_LINE_ROWS = 6;
const SIGNATURE = 'Имзо: ____________';
/** Natural row heights in points; every row is scaled by one factor so the two copies fill the printed A4 page (see rowScale). */
const ROW = { title: 24, info: 15, party: 28, address: 18, head: 26, line: 17, total: 18, cargo: 18, gap: 14 };
const CARGO_ROWS = 7;
const MAX_ROW_SCALE = 1.6;
const A4_POINTS = { width: 595.28, height: 841.89 };
const PAGE_MARGIN_INCHES = 0.4;
/** Column width in characters → points (Calibri 11: 7 px per character plus 5 px of padding, 96 dpi). */
const columnPoints = (width: number): number => (width * 7 + 5) * 0.75;
const FILL = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF2F2F2' } };
/**
 * The printed sheet uses 9.5 / 10.5 / 12.5 pt; Excel shrinks this sheet to the page width (about 86 %), so the same look takes
 * 11 / 12 / 14.5 pt here. Product names, addresses and the cargo block stand out: bold, one point larger than the rest.
 */
const BASE_SIZE = 11;
const TITLE_SIZE = 14.5;
const STRONG = { bold: true, size: 12 } as const;

interface CellStyle {
  bold?: boolean;
  size?: number;
  font?: string;
  align?: 'left' | 'center' | 'right';
  numFmt?: string;
  fill?: boolean;
}

function put(ws: ExcelJS.Worksheet, [r1, c1, r2, c2]: [number, number, number, number], value: string | number | null, style: CellStyle = {}): void {
  if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = BORDERS;
  const cell = ws.getCell(r1, c1);
  cell.value = value;
  cell.font = { name: style.font ?? FONT, size: style.size ?? BASE_SIZE, bold: Boolean(style.bold) };
  cell.alignment = { horizontal: style.align ?? 'left', vertical: 'middle', wrapText: true };
  if (style.numFmt) cell.numFmt = style.numFmt;
  if (style.fill) cell.fill = FILL;
}

/** "2026-12-08" → "08.12.2026". */
function displayDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

/** The factor that stretches the rows until both copies fill the page Excel prints them on (it shrinks the sheet to the page width). */
function rowScale(lineRows: number): number {
  const copy = ROW.title + 2 * ROW.info + ROW.party + 2 * ROW.address + ROW.head + lineRows * ROW.line + ROW.total + CARGO_ROWS * ROW.cargo;
  const natural = 2 * copy + ROW.gap;
  const sheetWidth = WIDTHS.reduce((sum, width) => sum + columnPoints(width), 0);
  const printable = { width: A4_POINTS.width - 2 * PAGE_MARGIN_INCHES * 72, height: A4_POINTS.height - 2 * PAGE_MARGIN_INCHES * 72 };
  const shrink = Math.min(1, printable.width / sheetWidth);
  // 3 % short of the page so a rounding difference never spills a second page.
  return Math.min(MAX_ROW_SCALE, Math.max(1, (printable.height / shrink / natural) * 0.97));
}

/** Writes one copy starting at `top`; returns the first free row below it. */
function writeCopy(ws: ExcelJS.Worksheet, top: number, sale: SaleView, scale: number): number {
  const height = (row: number, points: number): void => {
    ws.getRow(row).height = points * scale;
  };
  const left = (row: number, text: string, style: CellStyle = {}): void => put(ws, [row, 1, row, 2], text, style);
  const right = (row: number, text: string, style: CellStyle = {}): void => put(ws, [row, 3, row, LAST_COLUMN], text, style);

  const title = sale.status === 'cancelled' ? 'ТОВАР НАКЛАДНАЯ (ЮК ЖЎНАТИШ ҲУЖЖАТИ) — БЕКОР ҚИЛИНГАН' : 'ТОВАР НАКЛАДНАЯ (ЮК ЖЎНАТИШ ҲУЖЖАТИ)';
  put(ws, [top, 1, top, LAST_COLUMN], title, { bold: true, size: TITLE_SIZE, align: 'center' });
  height(top, ROW.title);
  height(top + 1, ROW.info);
  height(top + 2, ROW.info);
  left(top + 1, `Накладной ${sale.number}`, { bold: true });
  right(top + 1, `Сана: ${displayDate(sale.date)}`, { bold: true });
  left(top + 2, 'Сотувчи (Жўнатувчи):', { bold: true, fill: true });
  right(top + 2, 'Олувчи (Харидор):', { bold: true, fill: true });
  left(top + 3, `Корхона номи: ${sale.sellerName}`, { bold: true });
  right(top + 3, `Корхона: ${sale.customer}`, { bold: true });
  height(top + 3, ROW.party);
  put(ws, [top + 4, 1, top + 5, 2], `Манзил: ${sale.sellerAddress}`, STRONG);
  put(ws, [top + 4, 3, top + 5, LAST_COLUMN], `Манзил: ${sale.customerAddress}`, STRONG);
  height(top + 4, ROW.address);
  height(top + 5, ROW.address);

  const header = top + 6;
  ['№', 'Товар номи', 'Ўлчов бирлиги', 'Пачка ичи', 'Миқдори (м³)', 'Пачка сони', 'Жами сумма'].forEach((text, i) =>
    put(ws, [header, i + 1, header, i + 1], text, i === 1 ? { ...STRONG, align: 'center', fill: true } : { bold: true, align: 'center', fill: true }),
  );
  height(header, ROW.head);

  const rows = Math.max(MIN_LINE_ROWS, sale.lines.length);
  for (let i = 0; i < rows; i++) {
    const row = header + 1 + i;
    const line = sale.lines[i];
    put(ws, [row, 1, row, 1], i + 1, { align: 'center' });
    put(ws, [row, 2, row, 2], line ? nakladnoyProductName(line.name) : null, STRONG);
    put(ws, [row, 3, row, 3], 'м.куб', { align: 'center' });
    put(ws, [row, 4, row, 4], line ? `${line.perPack} ш` : null, { align: 'center' });
    put(ws, [row, 5, row, 5], line ? line.m3 : null, { align: 'right', numFmt: '0.000' });
    put(ws, [row, 6, row, 6], line ? `${line.packs} п` : null, { align: 'center' });
    put(ws, [row, 7, row, 7], line?.amount ?? null, { align: 'right', numFmt: '#,##0' });
    height(row, ROW.line);
  }

  const total = header + 1 + rows;
  put(ws, [total, 1, total, 3], 'Жами:', { bold: true, align: 'right', fill: true });
  put(ws, [total, 4, total, 4], null, { fill: true });
  put(ws, [total, 5, total, 5], sale.totals.m3, { bold: true, align: 'right', numFmt: '0.000', fill: true });
  put(ws, [total, 6, total, 6], `${sale.totals.packs} п`, { bold: true, align: 'center', fill: true });
  put(ws, [total, 7, total, 7], sale.totals.amount, { bold: true, align: 'right', numFmt: '#,##0', fill: true });
  height(total, ROW.total);

  const cargo = total + 1;
  left(cargo, 'Юк маълумотлари', { ...STRONG, fill: true });
  right(cargo, 'Топширдим / Қабул қилдим', { bold: true, align: 'center', fill: true });
  left(cargo + 1, `Юк оғирлиги: ${sale.totals.tons.toFixed(2)} т`, STRONG);
  right(cargo + 1, 'Топширди (омборчи):', { bold: true });
  left(cargo + 2, `Транспорт тури: ${sale.transport}`, STRONG);
  right(cargo + 2, `ФИШ: ${sale.handedBy}`, { bold: true });
  left(cargo + 3, `Автомашина рақами: ${sale.vehicle}`, STRONG);
  right(cargo + 3, SIGNATURE, { bold: true });
  left(cargo + 4, `ФИШ: ${sale.driver}`, STRONG);
  right(cargo + 4, 'Қабул қилди (олувчи):', { bold: true });
  left(cargo + 5, `Tел: ${sale.driverPhone}`, STRONG);
  right(cargo + 5, `ФИШ: ${sale.receiver}`, { bold: true });
  left(cargo + 6, `Охрана: ${sale.guard}`, STRONG);
  right(cargo + 6, SIGNATURE, { bold: true });
  for (let row = cargo; row < cargo + CARGO_ROWS; row++) height(row, ROW.cargo);
  return cargo + 7;
}

export async function buildNakladnoyWorkbook(sale: SaleView): Promise<Buffer> {
  const wb = await newWorkbook();
  const ws = wb.addWorksheet('накладная', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
    views: [{ showGridLines: false }],
  });
  WIDTHS.forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });
  // The seller keeps one copy, the buyer the other: the same document twice on one page.
  const scale = rowScale(Math.max(MIN_LINE_ROWS, sale.lines.length));
  const afterFirst = writeCopy(ws, 1, sale, scale);
  // The gap is two half rows; the dashed cut line is the bottom edge of the first, so it runs through the middle (as on the printed sheet).
  ws.getRow(afterFirst).height = (ROW.gap * scale) / 2;
  ws.getRow(afterFirst + 1).height = (ROW.gap * scale) / 2;
  for (let column = 1; column <= LAST_COLUMN; column++) ws.getCell(afterFirst, column).border = { bottom: { style: 'dashed', color: { argb: 'FF777777' } } };
  const end = writeCopy(ws, afterFirst + 2, sale, scale);
  ws.pageSetup.printArea = `A1:G${end - 1}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
