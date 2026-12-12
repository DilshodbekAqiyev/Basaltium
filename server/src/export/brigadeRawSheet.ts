// One brigade's raw-material consumption sheet ("хом ашё миқдори N-бригада"): norm, actual per ton, quantity.
// The same model feeds the Excel file and the in-app print page, so the two always match.
import { newWorkbook } from './excel.js';
import { MONTHS_CYRILLIC_UPPER } from '../domain/defaults.js';
import type { MonthReport } from '../domain/report.js';
import type { BrigadeNumber, NormDisplay, ReportTexts } from '../domain/types.js';

/** A number to show, '-' for a dash, or null for an empty cell. */
export type SheetValue = number | '-' | null;

export interface BrigadeRawRow {
  kind: 'item' | 'subtotal';
  /** Running number of an item row; null on a subtotal. */
  number: number | null;
  name: string;
  unit: string;
  norm: SheetValue;
  /** Item rows the norm cell spans downward (the shared stone norm); 1 otherwise, 0 where covered by a span above. */
  normSpan: number;
  normDecimals: 0 | 2;
  /** Actual consumption per ton produced by this brigade. */
  perTon: SheetValue;
  amount: SheetValue;
}

export interface BrigadeRawSheet {
  brigade: BrigadeNumber;
  title: string;
  approvalDate: string;
  approveWord: string;
  approverLine: string;
  rows: BrigadeRawRow[];
  signatures: string[];
}

const dashOrBlank = (mode: NormDisplay): SheetValue => (mode === 'dash' ? '-' : null);

/** Zero reads as a dash on the printed sheet. */
const quantity = (value: number): SheetValue => (Math.abs(value) < 1e-9 ? '-' : value);

export function buildBrigadeRawSheet(report: MonthReport, brigade: BrigadeNumber, texts: ReportTexts): BrigadeRawSheet {
  const index = brigade - 1;
  const tons = report.brigadeProductionTons[index] ?? 0;
  const perTonOf = (amount: number): SheetValue => (tons > 0 ? quantity(amount / tons) : '-');
  const rows: BrigadeRawRow[] = [];
  let number = 0;

  for (const section of report.rawSections) {
    const items = section.rows.filter((r) => !r.item.hiddenInExport);
    const sharedNorm = section.section === 'stone' && section.subtotal ? section.subtotal.norm : null;
    items.forEach((row, i) => {
      number += 1;
      const { item } = row;
      rows.push({
        kind: 'item',
        number,
        name: item.name,
        unit: item.unit,
        norm: sharedNorm !== null ? (i === 0 ? sharedNorm : null) : item.normDisplay === 'number' ? (item.norm ?? '-') : dashOrBlank(item.normDisplay),
        normSpan: sharedNorm !== null ? (i === 0 ? items.length : 0) : 1,
        normDecimals: sharedNorm !== null ? 0 : 2,
        perTon: item.perTonDisplay === 'number' ? perTonOf(row.byBrigade[index] ?? 0) : dashOrBlank(item.perTonDisplay),
        amount: quantity(row.byBrigade[index] ?? 0),
      });
    });
    if (section.subtotal && items.length > 0) {
      const amount = section.subtotal.byBrigade[index] ?? 0;
      rows.push({
        kind: 'subtotal',
        number: null,
        name: 'ЖАМИ:',
        unit: '',
        norm: section.subtotal.norm,
        normSpan: 1,
        normDecimals: 0,
        perTon: perTonOf(amount),
        amount: quantity(amount),
      });
    }
  }

  return {
    brigade,
    title: `${report.year}-йил ${MONTHS_CYRILLIC_UPPER[report.month - 1]} ойида ишлаб чиқариш учун сарфланган хом ашё миқдори ${texts.lineName}`,
    approvalDate: texts.rawApprovalDateLine.replace('{year}', String(report.year)),
    approveWord: texts.rawApproveWord,
    approverLine: texts.rawApproverLine,
    rows,
    signatures: texts.rawSignatures.filter((s) => s.trim() !== ''),
  };
}

const FONT = 'Times New Roman';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } as const;
const NAME_CHARS_PER_LINE = 40;

const numFmt = (decimals: number): string => (decimals === 0 ? '#,##0' : '#,##0.00');

export async function buildBrigadeRawWorkbook(sheet: BrigadeRawSheet): Promise<Buffer> {
  const wb = await newWorkbook();
  const ws = wb.addWorksheet('хом ашё', {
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
  [5, 42, 9, 12, 12, 16].forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });

  ws.mergeCells('A1:C3');
  const title = ws.getCell('A1');
  title.value = sheet.title;
  title.font = { name: FONT, bold: true, size: 12 };
  title.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  [sheet.approvalDate, sheet.approveWord, sheet.approverLine].forEach((text, i) => {
    ws.mergeCells(i + 1, 4, i + 1, 6);
    const cell = ws.getCell(i + 1, 4);
    cell.value = text;
    cell.font = { name: FONT, bold: i > 0, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(i + 1).height = 24;
  });

  const headerRow = 4;
  ['№', 'ХОМ АШЁ НОМИ', 'ЎЛЧОВ БИРЛИГИ', '1 тн учун Норма', '1 тн учун Сарф', 'МИҚДОРИ'].forEach((text, i) => {
    const cell = ws.getCell(headerRow, i + 1);
    cell.value = text;
    cell.font = { name: FONT, bold: true, size: 11 };
    cell.fill = YELLOW;
    cell.border = BORDERS;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  ws.getRow(headerRow).height = 48;

  let rowNo = headerRow;
  for (const row of sheet.rows) {
    rowNo += 1;
    const isSubtotal = row.kind === 'subtotal';
    const cells: [number, string | number | null, number | null][] = [
      [1, row.number, null],
      [2, row.name, null],
      [3, row.unit, null],
      [4, row.norm, row.normDecimals],
      [5, row.perTon, 2],
      [6, row.amount, 2],
    ];
    for (const [col, value, decimals] of cells) {
      const cell = ws.getCell(rowNo, col);
      cell.value = value;
      cell.font = { name: FONT, bold: isSubtotal, size: 11 };
      cell.border = BORDERS;
      if (isSubtotal) cell.fill = YELLOW;
      cell.alignment = {
        horizontal: col === 2 ? (isSubtotal ? 'center' : 'left') : col >= 4 ? 'right' : 'center',
        vertical: 'middle',
        wrapText: col === 2,
      };
      if (decimals !== null && typeof value === 'number') cell.numFmt = numFmt(decimals);
    }
    if (row.normSpan > 1) {
      ws.mergeCells(rowNo, 4, rowNo + row.normSpan - 1, 4);
      ws.getCell(rowNo, 4).alignment = { horizontal: 'center', vertical: 'middle' };
    }
    ws.getRow(rowNo).height = 20 * Math.max(1, Math.ceil(row.name.length / NAME_CHARS_PER_LINE));
  }

  const signatureRows = Math.max(1, sheet.signatures.length);
  sheet.signatures.forEach((text, i) => {
    const r = rowNo + 2 + i;
    ws.mergeCells(r, 1, r, 6);
    const cell = ws.getCell(r, 1);
    cell.value = text;
    cell.font = { name: FONT, bold: true, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(r).height = 22;
  });

  ws.pageSetup.printArea = `A1:F${rowNo + 1 + signatureRows}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
