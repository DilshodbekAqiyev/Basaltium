// One brigade's finished-products sheet ("тайёр маҳсулот N-бригада"): what that brigade produced in the month.
// Laid out like the monthly product sheet: the left half lists the products, the right half the raw material
// spent on each, and the two halves print as two A4 landscape pages. One model feeds the Excel file and the
// in-app print page.
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { MONTHS_CYRILLIC_TITLE } from '../domain/defaults.js';
import type { MonthReport, ProductRow } from '../domain/report.js';
import type { BrigadeNumber, ProductSection, ReportTexts } from '../domain/types.js';

export interface BrigadeProductRow {
  kind: 'item' | 'subtotal' | 'total';
  /** Running number inside its section; null on totals. */
  number: number | null;
  name: string;
  length: number | null;
  width: number | null;
  thickness: number | null;
  density: number | null;
  perPack: number | null;
  packs: number;
  tons: number;
  m2: number;
  m3: number;
  /** Raw material spent on this row, one value per allocation column. */
  allocations: number[];
}

export interface BrigadeProductSheet {
  brigade: BrigadeNumber;
  title: string;
  approveWord: string;
  approverLine: string;
  approverLineRight: string;
  allocationNames: string[];
  rows: BrigadeProductRow[];
  signaturesLeft: string[];
  signaturesRight: string[];
}

const SECTION_TOTAL_LABEL: Record<ProductSection, string> = {
  main: 'ЖАМИ:',
  nk: 'ЖАМИ:',
  sort2: '2-СОРТ ЖАМИ:',
  sort3: '3-СОРТ ЖАМИ:',
};

const byMarka = (a: ProductRow, b: ProductRow): number =>
  a.item.density - b.item.density || a.item.thickness - b.item.thickness || a.item.length - b.item.length || a.item.width - b.item.width;

const nonBlank = (lines: string[]): string[] => lines.filter((s) => s.trim() !== '');

type Figures = Pick<BrigadeProductRow, 'packs' | 'tons' | 'm2' | 'm3' | 'allocations'>;

/** Sums rows' figures; subtotals and the grand total share this one path. */
function sumRows(rows: BrigadeProductRow[], columns: number): Figures {
  const allocations = Array.from({ length: columns }, (_, i) => rows.reduce((acc, r) => acc + (r.allocations[i] ?? 0), 0));
  return rows.reduce(
    (acc, r) => ({ ...acc, packs: acc.packs + r.packs, tons: acc.tons + r.tons, m2: acc.m2 + r.m2, m3: acc.m3 + r.m3 }),
    { packs: 0, tons: 0, m2: 0, m3: 0, allocations },
  );
}

/** Figures of the packs this brigade produced, from the grade's own dimensions (same formulas as the report). */
function itemRow(row: ProductRow, packs: number, number: number): BrigadeProductRow {
  const { item } = row;
  const m3 = (item.length * item.width * item.thickness * item.perPack * packs) / 1e9;
  return {
    kind: 'item',
    number,
    name: item.name,
    length: item.length,
    width: item.width,
    thickness: item.thickness,
    density: item.density,
    perPack: item.perPack,
    packs,
    tons: (m3 * item.density) / 1000,
    m2: (item.length * item.width * item.perPack * packs) / 1e6,
    m3,
    allocations: [],
  };
}

const totalRow = (name: string, kind: 'subtotal' | 'total', figures: Figures): BrigadeProductRow => ({
  kind,
  number: null,
  name,
  length: null,
  width: null,
  thickness: null,
  density: null,
  perPack: null,
  ...figures,
});

/** The brigade's own consumption of each allocation raw material, shared out by the tons of each product. */
function allocationTotals(report: MonthReport, index: number): number[] {
  const rawRows = report.rawSections.flatMap((s) => s.rows);
  return report.allocationItems.map((raw) => rawRows.find((r) => r.item.id === raw.id)?.byBrigade[index] ?? 0);
}

export function buildBrigadeProductSheet(report: MonthReport, brigade: BrigadeNumber, texts: ReportTexts): BrigadeProductSheet {
  const index = brigade - 1;
  const columns = report.allocationItems.length;
  const sections: BrigadeProductRow[][] = [];
  const labels: ProductSection[] = [];

  for (const section of report.productSections) {
    const produced = section.rows.filter((r) => (r.byBrigade[index] ?? 0) !== 0).sort(byMarka);
    if (produced.length === 0) continue;
    sections.push(produced.map((r, i) => itemRow(r, r.byBrigade[index] ?? 0, i + 1)));
    labels.push(section.section);
  }

  const allTons = sections.flat().reduce((acc, r) => acc + r.tons, 0);
  const spent = allocationTotals(report, index);
  for (const row of sections.flat()) {
    row.allocations = spent.map((amount) => (allTons > 0 ? (amount * row.tons) / allTons : 0));
  }

  const rows: BrigadeProductRow[] = [];
  sections.forEach((items, i) => {
    rows.push(...items);
    if (sections.length > 1) rows.push(totalRow(SECTION_TOTAL_LABEL[labels[i]], 'subtotal', sumRows(items, columns)));
  });
  if (sections.length > 0) rows.push(totalRow('ХАММАСИ:', 'total', sumRows(sections.flat(), columns)));

  return {
    brigade,
    title: `${brigade}-бригада ${report.year}-йил ${MONTHS_CYRILLIC_TITLE[report.month - 1]} ойида ишлаб чикарилган тайёр махсулотлар ХИСОБОТИ.`,
    approveWord: texts.productApproveWord,
    approverLine: texts.productApproverLine,
    approverLineRight: texts.productApproverLineRight,
    allocationNames: report.allocationItems.map((raw) => raw.name),
    rows,
    signaturesLeft: nonBlank(texts.productSignatures),
    signaturesRight: nonBlank(texts.productSignaturesRight),
  };
}

const FONT = 'Times New Roman';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } as const;
const NAME_CHARS_PER_LINE = 26;
/** Left half: № name length width thickness density perPack packs tons m2 m3. */
const LEFT_WIDTHS = [5, 26, 8, 7, 9, 8, 7, 10, 9, 12, 10];
const LEFT_COLUMNS = LEFT_WIDTHS.length;
const NUMBER_WIDTH = 13;
const ALLOCATION_WIDTH = 11.5;
/** A header this long (the emulsion) needs a wide column to stay readable. */
const LONG_NAME_CHARS = 100;
const LONG_NAME_WIDTH = 21.44;
/** Column after which page 2 starts (the manual column break). */
const PAGE_BREAK_AFTER = LEFT_COLUMNS;
/** Printable width of A4 landscape between 0.39in margins, in pixels at 96 dpi. */
const PRINTABLE_PX = (11.69 - 2 * 0.3937) * 96;
const columnPx = (width: number): number => width * 7 + 5;
const HEADER_ROWS = 4;
const LEFT_HEADERS = ['№', 'МАХСУЛОТ НОМИ ВА ЎЛЧАМЛАРИ', 'узунлик', 'эни', 'қалинлик', 'зичлик'];
const QUANTITY_HEADERS = ['пачка ичи', 'пачка', 'тн', 'м2', 'м3'];

/** Column letter for 1..26; the sheet is at most 11 + 1 + 9 = 21 columns wide. */
const columnLetter = (n: number): string => String.fromCharCode(64 + n);

/** Page 2's columns: № and one per allocation raw material, wider for a very long name. */
function rightWidths(names: string[]): number[] {
  const widths = names.map((n) => (n.length > LONG_NAME_CHARS ? LONG_NAME_WIDTH : ALLOCATION_WIDTH));
  return [NUMBER_WIDTH, ...(widths.length > 0 ? widths : [ALLOCATION_WIDTH])];
}

/** Print scale that fits the wider page on one sheet of paper; 100 when it already fits. */
function printScale(widths: number[]): number {
  const pages = [widths.slice(0, LEFT_COLUMNS), widths.slice(LEFT_COLUMNS)];
  const widest = Math.max(...pages.map((w) => w.reduce((acc, x) => acc + columnPx(x), 0)));
  return Math.min(100, Math.floor((PRINTABLE_PX / widest) * 100));
}

/** ExcelJS cannot write column breaks, so the one between the two pages is added to the saved file. */
async function addPageBreak(buffer: Buffer, afterColumn: number, lastRow: number): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const path = 'xl/worksheets/sheet1.xml';
  const xml = await zip.file(path)?.async('string');
  if (xml === undefined) throw new Error('worksheet xml missing from the generated workbook');
  const breaks = `<colBreaks count="1" manualBreakCount="1"><brk id="${afterColumn}" max="${lastRow}" man="1"/></colBreaks>`;
  // Schema order: pageSetup / headerFooter / rowBreaks come before colBreaks, drawing and the rest after it.
  const anchor = /<pageSetup[^>]*\/>(?:<headerFooter[\s\S]*?<\/headerFooter>|<headerFooter[^>]*\/>)?(?:<rowBreaks[\s\S]*?<\/rowBreaks>)?/.exec(xml);
  if (anchor === null) throw new Error('pageSetup not found in the generated worksheet');
  zip.file(path, xml.replace(anchor[0], anchor[0] + breaks));
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

function styled(cell: ExcelJS.Cell, value: ExcelJS.CellValue, opts: { bold?: boolean; fill?: boolean; border?: boolean; h?: 'left' | 'center' | 'right'; format?: string; size?: number }): void {
  cell.value = value;
  cell.font = { name: FONT, bold: opts.bold ?? false, size: opts.size ?? 11 };
  if (opts.fill) cell.fill = YELLOW;
  if (opts.border) cell.border = BORDERS;
  cell.alignment = { horizontal: opts.h ?? 'center', vertical: 'middle', wrapText: true };
  if (opts.format && typeof value === 'number') cell.numFmt = opts.format;
}

function writeHeader(ws: ExcelJS.Worksheet, sheet: BrigadeProductSheet, rightFirst: number, rightLast: number): void {
  const yellowRows = Array.from({ length: HEADER_ROWS }, (_, i) => i + 1);
  for (const r of yellowRows) for (let c = 1; c <= rightLast; c += 1) ws.getCell(r, c).fill = YELLOW;

  ws.mergeCells(1, 1, 2, 5);
  styled(ws.getCell(1, 1), sheet.title, { bold: true, fill: true, size: 12 });
  ws.mergeCells(1, 6, 1, LEFT_COLUMNS);
  styled(ws.getCell(1, 6), sheet.approveWord, { bold: true, fill: true });
  ws.mergeCells(2, 6, 2, LEFT_COLUMNS);
  styled(ws.getCell(2, 6), sheet.approverLine, { bold: true, fill: true });
  ws.mergeCells(3, 7, 3, LEFT_COLUMNS);
  styled(ws.getCell(3, 7), 'МИҚДОРИ', { bold: true, fill: true, border: true });

  LEFT_HEADERS.forEach((text, i) => {
    ws.mergeCells(3, i + 1, 4, i + 1);
    styled(ws.getCell(3, i + 1), text, { bold: true, fill: true, border: true });
  });
  QUANTITY_HEADERS.forEach((text, i) => styled(ws.getCell(4, 7 + i), text, { bold: true, fill: true, border: true }));

  // Title takes the first four columns of page 2 when there are that many; fewer raw materials shrink it.
  const mid = rightFirst + Math.max(1, Math.min(4, rightLast - rightFirst - 1));
  ws.mergeCells(1, rightFirst, 2, mid - 1);
  styled(ws.getCell(1, rightFirst), sheet.title, { bold: true, fill: true, size: 12 });
  ws.mergeCells(1, mid, 1, rightLast);
  styled(ws.getCell(1, mid), sheet.approveWord, { bold: true, fill: true });
  ws.mergeCells(2, mid, 2, rightLast);
  styled(ws.getCell(2, mid), sheet.approverLineRight, { bold: true, fill: true });

  ws.mergeCells(3, rightFirst, 4, rightFirst);
  styled(ws.getCell(3, rightFirst), '№', { bold: true, fill: true, border: true });
  const names = sheet.allocationNames.length > 0 ? sheet.allocationNames : [''];
  names.forEach((name, i) => {
    ws.mergeCells(3, rightFirst + 1 + i, 4, rightFirst + 1 + i);
    styled(ws.getCell(3, rightFirst + 1 + i), name, { bold: true, fill: true, border: true, size: 10 });
  });
  ws.getRow(1).height = 24;
  ws.getRow(2).height = 24;
  ws.getRow(3).height = 22;
  ws.getRow(4).height = 70;
}

function writeRow(ws: ExcelJS.Worksheet, r: number, row: BrigadeProductRow, rightFirst: number, columns: number): void {
  const item = row.kind === 'item';
  const style = { bold: !item, fill: !item, border: true };
  if (item) {
    const cells: [number | string | null, string | null, 'left' | 'center' | 'right'][] = [
      [row.number, null, 'center'],
      [row.name, null, 'center'],
      [row.length, null, 'center'],
      [row.width, null, 'center'],
      [row.thickness, null, 'center'],
      [row.density, null, 'center'],
      [row.perPack, null, 'center'],
    ];
    cells.forEach(([value, format, h], i) => styled(ws.getCell(r, i + 1), value, { ...style, format: format ?? undefined, h }));
  } else {
    ws.mergeCells(r, 1, r, 7);
    styled(ws.getCell(r, 1), row.name, { ...style, h: 'right' });
  }
  styled(ws.getCell(r, 8), row.packs, { ...style, h: 'right', format: '#,##0' });
  styled(ws.getCell(r, 9), row.tons, { ...style, h: 'right', format: '#,##0.00' });
  styled(ws.getCell(r, 10), row.m2, { ...style, h: 'right', format: '#,##0.00' });
  styled(ws.getCell(r, 11), row.m3, { ...style, h: 'right', format: '#,##0.00' });

  const label = row.kind === 'total' ? 'ХАММАСИ' : row.kind === 'subtotal' ? 'ЖАМИ' : row.number;
  styled(ws.getCell(r, rightFirst), label, style);
  for (let i = 0; i < Math.max(columns, 1); i += 1) {
    styled(ws.getCell(r, rightFirst + 1 + i), columns > 0 ? (row.allocations[i] ?? 0) : null, { ...style, h: 'right', format: '#,##0.00' });
  }
  ws.getRow(r).height = 20 * Math.max(1, Math.ceil(row.name.length / NAME_CHARS_PER_LINE));
}

function writeSignatures(ws: ExcelJS.Worksheet, from: number, left: string[], right: string[], rightFirst: number, rightLast: number): number {
  const count = Math.max(1, left.length, right.length);
  for (let i = 0; i < count; i += 1) {
    const r = from + i;
    ws.mergeCells(r, 1, r, LEFT_COLUMNS);
    styled(ws.getCell(r, 1), left[i] ?? null, { bold: true });
    ws.mergeCells(r, rightFirst, r, rightLast);
    styled(ws.getCell(r, rightFirst), right[i] ?? null, { bold: true });
    ws.getRow(r).height = 22;
  }
  return from + count - 1;
}

export async function buildBrigadeProductWorkbook(sheet: BrigadeProductSheet): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('тайёр маҳсулот', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: false,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    },
    views: [{ showGridLines: false, style: 'pageBreakPreview', zoomScale: 60, zoomScaleNormal: 79 }],
  });
  const columns = sheet.allocationNames.length;
  const right = rightWidths(sheet.allocationNames);
  const rightFirst = LEFT_COLUMNS + 1;
  const rightLast = LEFT_COLUMNS + right.length;
  [...LEFT_WIDTHS, ...right].forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });

  writeHeader(ws, sheet, rightFirst, rightLast);
  let rowNo = HEADER_ROWS;
  for (const row of sheet.rows) {
    rowNo += 1;
    writeRow(ws, rowNo, row, rightFirst, columns);
  }
  const last = writeSignatures(ws, rowNo + 2, sheet.signaturesLeft, sheet.signaturesRight, rightFirst, rightLast);

  ws.pageSetup.printArea = `A1:${columnLetter(rightLast)}${last}`;
  ws.pageSetup.scale = printScale([...LEFT_WIDTHS, ...right]);
  return addPageBreak(Buffer.from(await wb.xlsx.writeBuffer()), PAGE_BREAK_AFTER, last);
}
