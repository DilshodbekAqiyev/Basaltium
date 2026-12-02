// One brigade's finished-products sheet ("тайёр маҳсулот N-бригада"): what that brigade produced in the month.
// Like the raw-material sheet, one model feeds the Excel file and the in-app print page.
import ExcelJS from 'exceljs';
import { MONTHS_CYRILLIC_TITLE } from '../domain/defaults.js';
import type { MonthReport, ProductRow } from '../domain/report.js';
import type { BrigadeNumber, ProductSection, ReportTexts } from '../domain/types.js';

export interface BrigadeProductRow {
  kind: 'item' | 'subtotal' | 'total';
  /** Running number of an item row; null on totals. */
  number: number | null;
  name: string;
  /** Length × width × thickness in mm; empty on totals. */
  size: string;
  density: number | null;
  perPack: number | null;
  packs: number;
  tons: number;
  m2: number;
  m3: number;
}

export interface BrigadeProductSheet {
  brigade: BrigadeNumber;
  title: string;
  approveWord: string;
  approverLine: string;
  rows: BrigadeProductRow[];
  signaturesLeft: string[];
  signaturesRight: string[];
}

const SECTION_TOTAL_LABEL: Record<ProductSection, string> = {
  main: 'ЖАМИ:',
  nk: 'НК ЖАМИ:',
  sort2: '2-СОРТ ЖАМИ:',
  sort3: '3-СОРТ ЖАМИ:',
};

const byMarka = (a: ProductRow, b: ProductRow): number =>
  a.item.density - b.item.density || a.item.thickness - b.item.thickness || a.item.length - b.item.length || a.item.width - b.item.width;

const nonBlank = (lines: string[]): string[] => lines.filter((s) => s.trim() !== '');

/** Sums rows' figures; a plain value object so subtotals and the grand total share one path. */
function sumRows(rows: BrigadeProductRow[]): Pick<BrigadeProductRow, 'packs' | 'tons' | 'm2' | 'm3'> {
  return rows.reduce(
    (acc, r) => ({ packs: acc.packs + r.packs, tons: acc.tons + r.tons, m2: acc.m2 + r.m2, m3: acc.m3 + r.m3 }),
    { packs: 0, tons: 0, m2: 0, m3: 0 },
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
    size: `${item.length}×${item.width}×${item.thickness}`,
    density: item.density,
    perPack: item.perPack,
    packs,
    tons: (m3 * item.density) / 1000,
    m2: (item.length * item.width * item.perPack * packs) / 1e6,
    m3,
  };
}

export function buildBrigadeProductSheet(report: MonthReport, brigade: BrigadeNumber, texts: ReportTexts): BrigadeProductSheet {
  const index = brigade - 1;
  const rows: BrigadeProductRow[] = [];
  const sections: BrigadeProductRow[][] = [];
  const labels: ProductSection[] = [];
  let number = 0;

  for (const section of report.productSections) {
    const produced = section.rows.filter((r) => (r.byBrigade[index] ?? 0) !== 0).sort(byMarka);
    if (produced.length === 0) continue;
    sections.push(
      produced.map((r) => {
        number += 1;
        return itemRow(r, r.byBrigade[index] ?? 0, number);
      }),
    );
    labels.push(section.section);
  }

  sections.forEach((items, i) => {
    rows.push(...items);
    if (sections.length > 1) {
      rows.push({ kind: 'subtotal', number: null, name: SECTION_TOTAL_LABEL[labels[i]], size: '', density: null, perPack: null, ...sumRows(items) });
    }
  });
  if (sections.length > 0) {
    rows.push({ kind: 'total', number: null, name: 'ХАММАСИ:', size: '', density: null, perPack: null, ...sumRows(sections.flat()) });
  }

  return {
    brigade,
    title: `${texts.lineName} ${report.year}-йил ${MONTHS_CYRILLIC_TITLE[report.month - 1]} ойида ${brigade}-бригада ишлаб чиқарган тайёр маҳсулотлар ҲИСОБОТИ`,
    approveWord: texts.productApproveWord,
    approverLine: texts.productApproverLine,
    rows,
    signaturesLeft: nonBlank(texts.productSignatures),
    signaturesRight: nonBlank(texts.productSignaturesRight),
  };
}

const FONT = 'Times New Roman';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } as const;
const NAME_CHARS_PER_LINE = 30;
const COLUMN_WIDTHS = [5, 34, 16, 9, 9, 11, 11, 11, 11];
const HEADERS = ['№', 'МАҲСУЛОТ НОМИ', 'ЎЛЧАМИ (мм)', 'ЗИЧЛИК', 'ДОНА/ ПАЧКА', 'ПАЧКА', 'тн', 'м²', 'м³'];
const LAST_COLUMN = COLUMN_WIDTHS.length;

export async function buildBrigadeProductWorkbook(sheet: BrigadeProductSheet): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('тайёр маҳсулот', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    },
    views: [{ showGridLines: false }],
  });
  COLUMN_WIDTHS.forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });

  ws.mergeCells('A1:E3');
  const title = ws.getCell('A1');
  title.value = sheet.title;
  title.font = { name: FONT, bold: true, size: 12 };
  title.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  [sheet.approveWord, sheet.approverLine].forEach((text, i) => {
    ws.mergeCells(i + 1, 6, i + 1, LAST_COLUMN);
    const cell = ws.getCell(i + 1, 6);
    cell.value = text;
    cell.font = { name: FONT, bold: true, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(i + 1).height = 24;
  });

  const headerRow = 4;
  HEADERS.forEach((text, i) => {
    const cell = ws.getCell(headerRow, i + 1);
    cell.value = text;
    cell.font = { name: FONT, bold: true, size: 11 };
    cell.fill = YELLOW;
    cell.border = BORDERS;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  ws.getRow(headerRow).height = 40;

  let rowNo = headerRow;
  for (const row of sheet.rows) {
    rowNo += 1;
    const isItem = row.kind === 'item';
    const cells: [number, string | number | null, string | null][] = [
      [1, row.number, null],
      [2, row.name, null],
      [3, row.size, null],
      [4, row.density, '#,##0'],
      [5, row.perPack, '#,##0'],
      [6, row.packs, '#,##0'],
      [7, row.tons, '#,##0.000'],
      [8, row.m2, '#,##0.00'],
      [9, row.m3, '#,##0.000'],
    ];
    for (const [col, value, format] of cells) {
      const cell = ws.getCell(rowNo, col);
      cell.value = value;
      cell.font = { name: FONT, bold: !isItem, size: 11 };
      cell.border = BORDERS;
      if (!isItem) cell.fill = YELLOW;
      cell.alignment = {
        horizontal: col === 2 ? (isItem ? 'left' : 'center') : col >= 6 ? 'right' : 'center',
        vertical: 'middle',
        wrapText: col === 2,
      };
      if (format !== null && typeof value === 'number') cell.numFmt = format;
    }
    ws.getRow(rowNo).height = 20 * Math.max(1, Math.ceil(row.name.length / NAME_CHARS_PER_LINE));
  }

  const signatureRows = Math.max(1, sheet.signaturesLeft.length, sheet.signaturesRight.length);
  for (let i = 0; i < signatureRows; i += 1) {
    const r = rowNo + 2 + i;
    ([[1, 4, sheet.signaturesLeft[i]], [5, LAST_COLUMN, sheet.signaturesRight[i]]] as const).forEach(([from, to, text]) => {
      ws.mergeCells(r, from, r, to);
      const cell = ws.getCell(r, from);
      cell.value = text ?? null;
      cell.font = { name: FONT, bold: true, size: 11 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    ws.getRow(r).height = 22;
  }

  ws.pageSetup.printArea = `A1:${String.fromCharCode(64 + LAST_COLUMN)}${rowNo + 1 + signatureRows}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
