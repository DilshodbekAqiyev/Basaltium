// One shift's daily sheets: the handover of finished products to the warehouse ("БРИГАДИР") and the shift
// chief's report with raw-material consumption ("СМЕНА БОШЛИҚЛАРИ"). One model feeds the Excel file and the
// in-app print page, so the two always match.
import type ExcelJS from 'exceljs';
import { newWorkbook } from './excel.js';
import type { BrigadeNumber, ProductDto, RawMaterialDto, RawSection, ReportTexts, Shift } from '../domain/types.js';

export interface ShiftSheetProduct {
  number: number;
  name: string;
  perPack: number;
  packs: number;
  m2: number;
  m3: number;
  kg: number;
}

export interface ShiftSheetRaw {
  kind: 'item' | 'subtotal';
  number: number | null;
  name: string;
  unit: string;
  norm: number | null;
  /** Rows the norm cell spans downward (the stone materials share one norm); 1 otherwise, 0 where covered by a span above. */
  normSpan: number;
  perTon: number | null;
  /** Null when nothing was entered for this material in the shift: the cell stays empty. */
  amount: number | null;
}

/** A raw material written under the finished products (the product side of the sheet), outside the produced totals. */
export interface ShiftSheetExtra {
  name: string;
  unit: string;
  /** Null when nothing was entered in the shift: the cell stays empty. */
  amount: number | null;
}

export interface ShiftSheet {
  brigade: BrigadeNumber;
  shift: Shift;
  /** "Смена № 1 Бригада № 3 08:00 дан 20:00 гача 07.04.2026-йил Ишлаб чиқарилган махсулотлар". */
  handoverTitle: string;
  /** Title of the shift chief's report. */
  chiefTitle: string;
  approveWord: string;
  approverLine: string;
  products: ShiftSheetProduct[];
  totals: Omit<ShiftSheetProduct, 'number' | 'name' | 'perPack'> & { tons: number };
  raws: ShiftSheetRaw[];
  extras: ShiftSheetExtra[];
  handoverSignatures: string[];
  chiefSignatures: string[];
}

const SHIFT_HOURS: Record<Shift, { number: number; from: string; to: string }> = {
  day: { number: 1, from: '08:00', to: '20:00' },
  night: { number: 2, from: '20:00', to: '08:00' },
};
/** Raw sections that get a "ЖАМИ" row; the utilities (power, gas, water) do not. */
const SUBTOTAL_SECTIONS: RawSection[] = ['stone', 'chemical'];
/** Raw sections written in the raw block; the product-side lines go under the products instead. */
const RAW_SECTION_ORDER: RawSection[] = ['stone', 'chemical', 'utility'];

const two = (n: number): string => String(n).padStart(2, '0');

function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return `${next.getUTCFullYear()}-${two(next.getUTCMonth() + 1)}-${two(next.getUTCDate())}`;
}

/**
 * The date as written on the sheet. A night shift runs into the next morning, so it shows both days
 * (01-02.12.2026; across a month or year end 30.11-01.12.2026 / 31.12.2026-01.01.2027).
 */
export function shiftDateText(date: string, shift: Shift): string {
  const [y, m, d] = date.split('-');
  if (shift === 'day') return `${d}.${m}.${y}`;
  const [ny, nm, nd] = nextDay(date).split('-');
  if (ny !== y) return `${d}.${m}.${y}-${nd}.${nm}.${ny}`;
  if (nm !== m) return `${d}.${m}-${nd}.${nm}.${y}`;
  return `${d}-${nd}.${m}.${y}`;
}

const sum = <T>(items: T[], pick: (item: T) => number): number => items.reduce((acc, item) => acc + pick(item), 0);

function productRow(product: ProductDto, packs: number, number: number): ShiftSheetProduct {
  const m3 = (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
  return {
    number,
    name: product.name,
    perPack: product.perPack,
    packs,
    m2: (product.length * product.width * product.perPack * packs) / 1e6,
    m3,
    kg: m3 * product.density,
  };
}

export interface ShiftSheetInput {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
  raw_use: Record<string, number>;
  product_out: Record<string, number>;
  raws: RawMaterialDto[];
  products: ProductDto[];
  texts: ReportTexts;
}

export function buildShiftSheet(input: ShiftSheetInput): ShiftSheet {
  const { date, shift, brigade, texts } = input;
  const hours = SHIFT_HOURS[shift];
  const dateText = shiftDateText(date, shift);

  const produced = input.products
    .filter((p) => (input.product_out[p.id] ?? 0) !== 0)
    .sort((a, b) => a.density - b.density || a.thickness - b.thickness || a.length - b.length || a.width - b.width);
  const products = produced.map((p, i) => productRow(p, input.product_out[p.id] ?? 0, i + 1));
  const kg = sum(products, (p) => p.kg);
  const tons = kg / 1000;
  const totals = { packs: sum(products, (p) => p.packs), m2: sum(products, (p) => p.m2), m3: sum(products, (p) => p.m3), kg, tons };

  const raws: ShiftSheetRaw[] = [];
  let number = 0;
  for (const section of RAW_SECTION_ORDER) {
    // Every raw material of the line is listed, entered or not, so the sheet reads like the paper form.
    const listed = input.raws.filter((r) => (r.dailySection ?? r.section) === section && ((r.active && !r.hiddenInExport) || (input.raw_use[r.id] ?? 0) !== 0));
    // The stone materials share one norm, written once across all their rows (as on the monthly sheet).
    const sharedNorm = section === 'stone' ? (listed[0]?.norm ?? null) : null;
    const items: ShiftSheetRaw[] = listed.map((r, i) => {
      number += 1;
      const entered = input.raw_use[r.id] ?? 0;
      const amount = entered !== 0 ? entered : null;
      const norm = sharedNorm !== null ? (i === 0 ? sharedNorm : null) : r.norm;
      const normSpan = sharedNorm !== null ? (i === 0 ? listed.length : 0) : 1;
      return { kind: 'item', number, name: r.name, unit: r.unit, norm, normSpan, perTon: amount !== null && tons > 0 ? amount / tons : null, amount };
    });
    raws.push(...items);
    if (items.length > 0 && SUBTOTAL_SECTIONS.includes(section)) {
      const entered = items.filter((r) => r.amount !== null);
      const amount = entered.length > 0 ? sum(entered, (r) => r.amount ?? 0) : null;
      raws.push({ kind: 'subtotal', number: null, name: 'ЖАМИ:', unit: '', norm: sharedNorm ?? sum(items, (r) => r.norm ?? 0), normSpan: 1, perTon: amount !== null && tons > 0 ? amount / tons : null, amount });
    }
  }

  const extras: ShiftSheetExtra[] = input.raws
    .filter((r) => r.dailySection === 'product' && ((r.active && !r.hiddenInExport) || (input.raw_use[r.id] ?? 0) !== 0))
    .map((r) => ({ name: r.name, unit: r.unit, amount: (input.raw_use[r.id] ?? 0) !== 0 ? (input.raw_use[r.id] ?? 0) : null }));

  return {
    brigade,
    shift,
    handoverTitle: `Смена № ${hours.number}  Бригада № ${brigade}   ${hours.from} дан  ${hours.to} гача  ${dateText}-йил Ишлаб чиқарилган махсулотлар`,
    chiefTitle: `Смена ${hours.number} Бригада № ${brigade}  ${dateText} йил.  ${hours.from} дан ${hours.to} гача Ишлаб чиқарилган махсулотлар ва хомашё сарфи тўғрисида маълумот.`,
    approveWord: texts.productApproveWord,
    approverLine: texts.productApproverLine,
    products,
    totals,
    raws,
    extras,
    handoverSignatures: texts.shiftHandoverSignatures.filter((s) => s.trim() !== ''),
    chiefSignatures: texts.shiftChiefSignatures.filter((s) => s.trim() !== ''),
  };
}

const FONT = 'Calibri';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
/** The light cream of the paper form: the title, the quantity column and the product block. */
const CREAM = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } } as const;

type CellStyle = { rotate?: number; bold?: boolean; border?: boolean; h?: 'left' | 'center' | 'right'; format?: string; size?: number; fill?: boolean };

function put(ws: ExcelJS.Worksheet, row: number, col: number, value: ExcelJS.CellValue, style: CellStyle = {}): void {
  const cell = ws.getCell(row, col);
  cell.value = value;
  cell.font = { name: FONT, bold: style.bold ?? false, size: style.size ?? 11 };
  if (style.border) cell.border = BORDERS;
  if (style.fill) cell.fill = CREAM;
  cell.alignment = { horizontal: style.h ?? 'center', vertical: 'middle', wrapText: true, ...(style.rotate ? { textRotation: style.rotate } : {}) };
  if (style.format && typeof value === 'number') cell.numFmt = style.format;
}

function merged(ws: ExcelJS.Worksheet, row: number, from: number, to: number, value: ExcelJS.CellValue, style: CellStyle = {}): void {
  if (to > from) ws.mergeCells(row, from, row, to);
  put(ws, row, from, value, style);
}

const PAGE_MARGINS = { left: 0.5, right: 0.4, top: 0.7, bottom: 0.7, header: 0.3, footer: 0.3 };

/** One copy of the handover sheet starting at `top`; returns its last row. */
function writeHandoverCopy(ws: ExcelJS.Worksheet, sheet: ShiftSheet, top: number): number {
  merged(ws, top, 1, 7, sheet.handoverTitle, { bold: true, h: 'left' });
  ws.getRow(top).height = 34;

  ws.mergeCells(top + 1, 1, top + 2, 1);
  put(ws, top + 1, 1, 'Т/р', { bold: true, border: true });
  ws.mergeCells(top + 1, 2, top + 2, 2);
  put(ws, top + 1, 2, 'Махсулот маркаси ва ўлчами', { bold: true, border: true });
  ws.mergeCells(top + 1, 3, top + 1, 7);
  put(ws, top + 1, 3, 'Миқдори', { bold: true, border: true });
  ['Пачка ичи (дона)', 'Пачка сони', 'м2', 'м3', 'кг'].forEach((text, i) => put(ws, top + 2, 3 + i, text, { bold: true, border: true }));
  for (let c = 1; c <= 7; c += 1) {
    ws.getCell(top + 1, c).border = BORDERS;
    ws.getCell(top + 2, c).border = BORDERS;
  }
  ws.getRow(top + 2).height = 31;

  let r = top + 2;
  for (const p of sheet.products) {
    r += 1;
    put(ws, r, 1, p.number, { border: true });
    put(ws, r, 2, p.name, { border: true, h: 'left' });
    put(ws, r, 3, p.perPack, { border: true });
    put(ws, r, 4, p.packs, { border: true, format: '#,##0' });
    put(ws, r, 5, p.m2, { border: true, format: '#,##0.00' });
    put(ws, r, 6, p.m3, { border: true, format: '#,##0.000' });
    put(ws, r, 7, p.kg, { border: true, format: '#,##0.00' });
    ws.getRow(r).height = 18;
  }
  r += 1;
  merged(ws, r, 1, 3, 'ЖАМИ:', { bold: true, border: true, h: 'right' });
  put(ws, r, 4, sheet.totals.packs, { bold: true, border: true, format: '#,##0' });
  put(ws, r, 5, sheet.totals.m2, { bold: true, border: true, format: '#,##0.00' });
  put(ws, r, 6, sheet.totals.m3, { bold: true, border: true, format: '#,##0.000' });
  put(ws, r, 7, sheet.totals.kg, { bold: true, border: true, format: '#,##0.00' });
  for (let c = 1; c <= 3; c += 1) ws.getCell(r, c).border = BORDERS;
  ws.getRow(r).height = 18;

  for (const line of sheet.handoverSignatures) {
    r += 2;
    merged(ws, r, 1, 7, line, { bold: true, h: 'left' });
  }
  return r;
}

function writeHandoverSheet(wb: ExcelJS.Workbook, sheet: ShiftSheet): void {
  const ws = wb.addWorksheet('БРИГАДИР', {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: PAGE_MARGINS },
    views: [{ showGridLines: false }],
  });
  [4.14, 31.71, 10.86, 10.86, 12.71, 12.14, 14].forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });
  // Two identical copies stacked on one page: the brigade keeps one, the warehouse the other.
  const firstEnd = writeHandoverCopy(ws, sheet, 2);
  const end = writeHandoverCopy(ws, sheet, firstEnd + 2);
  ws.pageSetup.printArea = `A1:G${end}`;
}

/** Empty product rows kept between the product-side raw materials and the products' total row. */
const EXTRAS_GAP = 4;

function writeChiefSheet(wb: ExcelJS.Workbook, sheet: ShiftSheet): void {
  const ws = wb.addWorksheet('СМЕНА БОШЛИҚЛАРИ', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: PAGE_MARGINS },
    views: [{ showGridLines: false }],
  });
  // A..F raw material, G a gap, H..N products.
  [4, 40.86, 8, 8.43, 14.29, 11.71, 3, 4, 33.14, 10.71, 9.86, 13.86, 12.57, 12].forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });
  merged(ws, 1, 6, 14, `${sheet.approverLine.trim()}  ${sheet.approveWord}`, { bold: true, size: 14 });
  ws.getRow(1).height = 19;
  merged(ws, 2, 1, 14, sheet.chiefTitle, { bold: true, size: 16, fill: true });
  ws.getRow(2).height = 44;

  const left = ['№', 'Номи', 'Ўлчови', '1тн у-н Норма', '1-тн у-н Сарф', 'Миқдори'];
  const right = ['№', 'Ишлаб чикарилган махсулот номи', 'пачка ичи (дона)', 'пачка', 'м2', 'м3', 'кг'];
  // "Ўлчови" is written rotated, as on the paper form.
  left.forEach((text, i) => put(ws, 3, 1 + i, text, { bold: true, border: true, rotate: i === 2 ? 90 : 0 }));
  right.forEach((text, i) => put(ws, 3, 8 + i, text, { bold: true, border: true }));
  ws.getRow(3).height = 69.75;

  // Both blocks run to the same last row; the shorter one is padded with empty ruled rows.
  const rows = Math.max(sheet.raws.length, sheet.products.length + sheet.extras.length + EXTRAS_GAP + 1);
  // Product-side raw materials sit EXTRAS_GAP empty rows above the products' total row, as on the paper form.
  const extrasStart = rows - 1 - EXTRAS_GAP - sheet.extras.length;
  for (let i = 0; i < rows; i += 1) {
    const r = 4 + i;
    ws.getRow(r).height = 21.75;
    for (let c = 1; c <= 6; c += 1) ws.getCell(r, c).border = BORDERS;
    for (let c = 8; c <= 14; c += 1) ws.getCell(r, c).border = BORDERS;
    const raw = sheet.raws[i];
    // Quantity column and product block are cream (the subtotal rows and the products' total row stay white).
    if (raw?.kind !== 'subtotal') ws.getCell(r, 6).fill = CREAM;
    if (i !== rows - 1) for (let c = 9; c <= 14; c += 1) ws.getCell(r, c).fill = CREAM;
    if (raw) {
      const sub = raw.kind === 'subtotal';
      put(ws, r, 1, raw.number, { border: true, bold: sub });
      put(ws, r, 2, raw.name, { border: true, bold: sub, h: sub ? 'right' : 'left', size: 10 });
      put(ws, r, 3, raw.unit, { border: true, bold: sub, size: 10 });
      if (raw.normSpan > 0) put(ws, r, 4, raw.norm, { border: true, bold: sub, format: '#,##0.00' });
      if (raw.normSpan > 1) ws.mergeCells(r, 4, r + raw.normSpan - 1, 4);
      put(ws, r, 5, raw.perTon, { border: true, bold: sub, format: '#,##0.00', h: 'right' });
      put(ws, r, 6, raw.amount, { border: true, bold: true, format: '#,##0.00', h: 'right' });
    }
    const product = sheet.products[i];
    if (product) {
      put(ws, r, 8, product.number, { border: true });
      put(ws, r, 9, product.name, { border: true });
      put(ws, r, 10, product.perPack, { border: true });
      put(ws, r, 11, product.packs, { border: true, format: '#,##0' });
      put(ws, r, 12, product.m2, { border: true, format: '#,##0.00', h: 'right' });
      put(ws, r, 13, product.m3, { border: true, format: '#,##0.000', h: 'right' });
      put(ws, r, 14, product.kg, { border: true, format: '#,##0.00', h: 'right' });
    } else if (i >= extrasStart && i < extrasStart + sheet.extras.length) {
      // Product-side raw material: name, unit and its quantity in the last column; not part of the produced totals.
      const extra = sheet.extras[i - extrasStart];
      if (extra) {
        put(ws, r, 9, extra.name, { border: true });
        put(ws, r, 10, extra.unit, { border: true });
        put(ws, r, 14, extra.amount, { border: true, format: '#,##0.00', h: 'right' });
      }
    } else if (i === rows - 1) {
      ws.mergeCells(r, 8, r, 10);
      put(ws, r, 8, 'МАХСУЛОТЛАР ЖАМИ:', { bold: true, border: true });
      put(ws, r, 11, sheet.totals.packs, { bold: true, border: true, format: '#,##0' });
      put(ws, r, 12, sheet.totals.m2, { bold: true, border: true, format: '#,##0.00', h: 'right' });
      put(ws, r, 13, sheet.totals.m3, { bold: true, border: true, format: '#,##0.000', h: 'right' });
      put(ws, r, 14, sheet.totals.kg, { bold: true, border: true, format: '#,##0.00', h: 'right' });
      for (let c = 8; c <= 10; c += 1) ws.getCell(r, c).border = BORDERS;
    }
  }

  // The produced tonnage closes the table, across both blocks.
  const tonsRow = 4 + rows;
  merged(ws, tonsRow, 1, 14, `Жами ишлаб чиқарилган махсулот: ${sheet.totals.tons.toFixed(3)} тонна`, { bold: true, border: true, size: 12 });
  for (let c = 1; c <= 14; c += 1) ws.getCell(tonsRow, c).border = BORDERS;
  ws.getRow(tonsRow).height = 24;

  // Signatures in a 2-column grid: shift chief and scale operator, then the energetic and the laborant.
  const base = tonsRow + 2;
  sheet.chiefSignatures.forEach((line, i) => {
    const r = base + Math.floor(i / 2) * 2;
    // Each line is centred inside its half of the sheet.
    if (i % 2 === 0) merged(ws, r, 1, 6, line, { bold: true, h: 'center', size: 12 });
    else merged(ws, r, 8, 14, line, { bold: true, h: 'center', size: 12 });
    ws.getRow(r).height = 20;
  });
  const last = base + Math.floor((Math.max(sheet.chiefSignatures.length, 1) - 1) / 2) * 2;
  ws.pageSetup.printArea = `A1:N${last}`;
}

export async function buildShiftWorkbook(sheet: ShiftSheet): Promise<Buffer> {
  const wb = await newWorkbook();
  writeHandoverSheet(wb, sheet);
  writeChiefSheet(wb, sheet);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
