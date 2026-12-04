// Raw-material receipts of a chosen period, laid out like the paper intake sheets ("ХОМ-АШЁ КИРИМ"):
// one section per material (rail deliveries apart), a ЖАМИ line each, and signature lines at the end.
// The same model feeds the Excel file and the in-app print page, so the two always match.
import ExcelJS from 'exceljs';

export interface ReceiptSource {
  date: string;
  item: string;
  invoiceQty: number;
  acceptedQty: number;
  supplier: string;
  wagons: number | null;
  note: string;
}

export interface ReceiptItemSource {
  id: string;
  name: string;
  unit: string;
  order: number;
}

export interface ReceiptSheetRow {
  number: number;
  date: string;
  invoiceQty: number;
  acceptedQty: number;
  diff: number;
  supplier: string;
  wagons: number | null;
  note: string;
}

export interface ReceiptSheetTotals {
  count: number;
  invoiceQty: number;
  acceptedQty: number;
  diff: number;
  wagons: number;
}

export interface ReceiptSheetSection {
  /** Material name, with the rail suffix for wagon deliveries. */
  name: string;
  unit: string;
  rows: ReceiptSheetRow[];
  totals: ReceiptSheetTotals;
}

export interface ReceiptSheet {
  title: string;
  /** Filters applied besides the period, one line each (empty when none). */
  filters: string[];
  sections: ReceiptSheetSection[];
  /** Sum of every section; null when the sections do not share one unit. */
  grandTotals: ReceiptSheetTotals | null;
  signatures: string[];
}

export const RAIL_SUFFIX = '(ТЕМИР ЙУЛ)';
export const RECEIPT_SIGNATURES = ['Омборчи: ______________________', 'Ишлаб чиқариш директори: ______________________'];

/** 'YYYY-MM-DD' → 'DD.MM.YYYY'. */
export const displayDate = (date: string): string => date.split('-').reverse().join('.');

const EMPTY: ReceiptSheetTotals = { count: 0, invoiceQty: 0, acceptedQty: 0, diff: 0, wagons: 0 };

function addRow(totals: ReceiptSheetTotals, row: { invoiceQty: number; acceptedQty: number; wagons: number | null }): ReceiptSheetTotals {
  return {
    count: totals.count + 1,
    invoiceQty: totals.invoiceQty + row.invoiceQty,
    acceptedQty: totals.acceptedQty + row.acceptedQty,
    diff: totals.diff + (row.acceptedQty - row.invoiceQty),
    wagons: totals.wagons + (row.wagons ?? 0),
  };
}

function addTotals(a: ReceiptSheetTotals, b: ReceiptSheetTotals): ReceiptSheetTotals {
  return {
    count: a.count + b.count,
    invoiceQty: a.invoiceQty + b.invoiceQty,
    acceptedQty: a.acceptedQty + b.acceptedQty,
    diff: a.diff + b.diff,
    wagons: a.wagons + b.wagons,
  };
}

export function buildReceiptSheet(rows: readonly ReceiptSource[], items: readonly ReceiptItemSource[], from: string, to: string, filters: string[]): ReceiptSheet {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const buckets = new Map<string, { item: ReceiptItemSource; rail: boolean; rows: ReceiptSource[] }>();
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const item = itemById.get(row.item);
    if (!item) continue;
    const rail = (row.wagons ?? 0) > 0;
    const key = `${item.id}|${rail}`;
    buckets.set(key, { item, rail, rows: [...(buckets.get(key)?.rows ?? []), row] });
  }
  const sections: ReceiptSheetSection[] = [...buckets.values()]
    .sort((a, b) => a.item.order - b.item.order || Number(a.rail) - Number(b.rail))
    .map(({ item, rail, rows: list }) => ({
      name: rail ? `${item.name} ${RAIL_SUFFIX}` : item.name,
      unit: item.unit,
      rows: list.map((r, i) => ({
        number: i + 1,
        date: displayDate(r.date),
        invoiceQty: r.invoiceQty,
        acceptedQty: r.acceptedQty,
        diff: r.acceptedQty - r.invoiceQty,
        supplier: r.supplier,
        wagons: r.wagons,
        note: r.note,
      })),
      totals: list.reduce(addRow, EMPTY),
    }));
  const oneUnit = new Set(sections.map((s) => s.unit)).size === 1;
  return {
    title: `ХОМ-АШЁ КИРИМ ${displayDate(from)} — ${displayDate(to)}`,
    filters,
    sections,
    grandTotals: oneUnit && sections.length > 1 ? sections.map((s) => s.totals).reduce(addTotals, EMPTY) : null,
    signatures: RECEIPT_SIGNATURES,
  };
}

const FONT = 'Times New Roman';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } as const;
const HEADERS = ['№', 'Сана', 'МАХСУЛОТ НОМИ', 'Кирим хати бўйича', 'Кабул қилиб олингани', 'Фарқ +/-', 'Корхона номи', 'ВАГОН', 'Изоҳ'];
const COLUMN_WIDTHS = [5, 12, 40, 16, 18, 12, 28, 9, 30];
const LAST_COLUMN = HEADERS.length;
/** Zero-based indexes of the cells in a row: quantities (invoice, accepted, difference) and the wagon count. */
const QTY_FIRST = 3;
const QTY_LAST = 5;
const WAGON_INDEX = 7;

export async function buildReceiptWorkbook(sheet: ReceiptSheet): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('кирим', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    },
    views: [{ showGridLines: false }],
  });
  COLUMN_WIDTHS.forEach((width, i) => {
    ws.getColumn(i + 1).width = width;
  });

  let rowNo = 1;
  const textLine = (text: string, size: number, bold: boolean, align: 'center' | 'left') => {
    ws.mergeCells(rowNo, 1, rowNo, LAST_COLUMN);
    const cell = ws.getCell(rowNo, 1);
    cell.value = text;
    cell.font = { name: FONT, bold, size };
    cell.alignment = { horizontal: align, vertical: 'middle' };
    ws.getRow(rowNo).height = size + 12;
    rowNo += 1;
  };
  textLine(sheet.title, 14, true, 'center');
  for (const line of sheet.filters) textLine(line, 11, false, 'left');
  rowNo += 1;

  const writeRow = (values: (string | number | null)[], options: { bold?: boolean; fill?: boolean; header?: boolean }) => {
    values.forEach((value, i) => {
      const cell = ws.getCell(rowNo, i + 1);
      cell.value = value;
      cell.font = { name: FONT, bold: Boolean(options.bold), size: 11 };
      cell.border = BORDERS;
      if (options.fill) cell.fill = YELLOW;
      const isQuantity = typeof value === 'number' && i >= QTY_FIRST && i <= QTY_LAST;
      if (isQuantity) cell.numFmt = '#,##0.00';
      cell.alignment = {
        horizontal: options.header ? 'center' : isQuantity ? 'right' : i === 0 || i === 1 || i === WAGON_INDEX ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
    });
    ws.getRow(rowNo).height = options.header ? 36 : 20;
    rowNo += 1;
  };
  const totalsRow = (label: string, t: ReceiptSheetTotals) =>
    writeRow([null, null, label, t.invoiceQty, t.acceptedQty, t.diff, null, t.wagons || null, null], { bold: true, fill: true });

  for (const section of sheet.sections) {
    writeRow(HEADERS, { bold: true, fill: true, header: true });
    for (const r of section.rows) {
      writeRow([r.number, r.date, section.name, r.invoiceQty, r.acceptedQty, r.diff, r.supplier, r.wagons, r.note], {});
    }
    totalsRow('ЖАМИ:', section.totals);
    rowNo += 1;
  }
  if (sheet.grandTotals) {
    totalsRow('УМУМИЙ ЖАМИ:', sheet.grandTotals);
    rowNo += 1;
  }

  rowNo += 1;
  for (const line of sheet.signatures) {
    textLine(line, 12, true, 'left');
    rowNo += 1;
  }
  ws.pageSetup.printArea = `A1:${String.fromCharCode(64 + LAST_COLUMN)}${rowNo}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
