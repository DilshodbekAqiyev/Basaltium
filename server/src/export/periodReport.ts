// The administrators' daily and monthly workbook: sales, finished-goods stock and attendance of one day or one month.
import type ExcelJS from 'exceljs';
import type { SaleView } from '../services/sales.js';
import type { StockRow, StockTotals } from '../services/stock.js';
import { newWorkbook } from './excel.js';

export interface AttendanceLine {
  brigade: number;
  fullName: string;
  position: string;
  /** A day's report: the mark of that day ('' = not marked). A month's report: leave empty. */
  mark: string;
  /** A month's report: counts per status. */
  days: { day: number; night: number; absent: number; leave: number };
  hours: number;
}

export interface PeriodReportInput {
  /** "Kunlik hisobot · 14.12.2026" */
  title: string;
  /** A day's report lists each worker's mark; a month's report counts the marks. */
  kind: 'day' | 'month';
  sales: SaleView[];
  stock: { rows: StockRow[]; totals: StockTotals };
  attendance: AttendanceLine[];
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7EEF7' } };
const THIN: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFBFBFBF' } };
const BORDER: Partial<ExcelJS.Borders> = { top: THIN, left: THIN, bottom: THIN, right: THIN };

interface Column {
  header: string;
  width: number;
  format?: string;
}

/** One sheet: a title row, the header, the data rows and (when given) a bold totals row. */
function table(wb: ExcelJS.Workbook, name: string, title: string, columns: Column[], rows: (string | number | null)[][], totals?: (string | number | null)[]): void {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3 }] });
  ws.columns = columns.map((c) => ({ width: c.width }));
  ws.mergeCells(1, 1, 1, columns.length);
  ws.getCell(1, 1).value = title;
  ws.getCell(1, 1).font = { bold: true, size: 13 };
  ws.getRow(3).values = columns.map((c) => c.header);
  ws.getRow(3).eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = HEADER_FILL;
    cell.border = BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  const body = totals ? [...rows, totals] : rows;
  body.forEach((values, i) => {
    const row = ws.getRow(4 + i);
    row.values = values;
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      if (col > columns.length) return;
      cell.border = BORDER;
      const format = columns[col - 1].format;
      if (format) cell.numFmt = format;
    });
    if (totals && i === body.length - 1) row.font = { bold: true };
  });
  if (body.length === 0) ws.getCell(4, 1).value = "Ma'lumot yo'q";
}

const PACKS = '#,##0';
const AMOUNT = '#,##0';
const FIG = '#,##0.00';

function salesSheet(wb: ExcelJS.Workbook, input: PeriodReportInput): void {
  const rows = input.sales.flatMap((s) =>
    s.lines.map((l) => [s.number, s.date, s.customer, l.name, l.packs, l.m3, l.tons, l.amount] as (string | number | null)[]),
  );
  const sum = (pick: (s: SaleView) => number): number => input.sales.reduce((acc, s) => acc + pick(s), 0);
  const amounts = input.sales.map((s) => s.totals.amount).filter((a): a is number => a !== null);
  const totals = ['Jami', `${input.sales.length} ta nakladnoy`, '', '', sum((s) => s.totals.packs), sum((s) => s.totals.m3), sum((s) => s.totals.tons), amounts.length ? amounts.reduce((a, b) => a + b, 0) : null];
  table(
    wb,
    'Sotuv',
    input.title,
    [
      { header: 'Nakladnoy №', width: 14 },
      { header: 'Sana', width: 12 },
      { header: 'Xaridor', width: 30 },
      { header: 'Mahsulot', width: 34 },
      { header: 'Pachka', width: 11, format: PACKS },
      { header: 'm³', width: 11, format: FIG },
      { header: 'Tonna', width: 11, format: FIG },
      { header: "Summa (so'm)", width: 16, format: AMOUNT },
    ],
    rows,
    totals,
  );
}

function stockSheet(wb: ExcelJS.Workbook, input: PeriodReportInput): void {
  const { rows, totals } = input.stock;
  table(
    wb,
    "Ombor qoldig'i",
    input.title,
    [
      { header: 'Mahsulot', width: 38 },
      { header: "Boshlang'ich (pachka)", width: 16, format: PACKS },
      { header: 'Ishlab chiqarildi', width: 16, format: PACKS },
      { header: 'Sotildi', width: 12, format: PACKS },
      { header: "Qoldiq (pachka)", width: 16, format: PACKS },
      { header: 'm³', width: 11, format: FIG },
      { header: 'Tonna', width: 11, format: FIG },
    ],
    rows.map((r) => [r.name, r.opening, r.produced, r.sold, r.balance, r.m3, r.tons]),
    ['Jami', totals.opening, totals.produced, totals.sold, totals.balance, totals.m3, totals.tons],
  );
}

const MARK_LABEL: Record<string, string> = { day: 'Kunduzgi', night: 'Tungi', absent: 'Kelmagan', leave: "Ta'til" };

function attendanceSheet(wb: ExcelJS.Workbook, input: PeriodReportInput): void {
  if (input.kind === 'day') {
    table(
      wb,
      'Davomat',
      input.title,
      [
        { header: 'Brigada', width: 10 },
        { header: 'Xodim', width: 34 },
        { header: 'Lavozim', width: 24 },
        { header: 'Holat', width: 16 },
        { header: 'Soat', width: 9, format: '0.#' },
      ],
      input.attendance.map((a) => [a.brigade, a.fullName, a.position, MARK_LABEL[a.mark] ?? 'Belgilanmagan', a.hours]),
    );
    return;
  }
  table(
    wb,
    'Davomat',
    input.title,
    [
      { header: 'Brigada', width: 10 },
      { header: 'Xodim', width: 34 },
      { header: 'Lavozim', width: 24 },
      { header: 'Ish kunlari', width: 12 },
      { header: 'Kunduzgi', width: 11 },
      { header: 'Tungi', width: 9 },
      { header: 'Kelmagan', width: 11 },
      { header: "Ta'til", width: 9 },
      { header: 'Jami soat', width: 11, format: '#,##0.#' },
    ],
    input.attendance.map((a) => [a.brigade, a.fullName, a.position, a.days.day + a.days.night, a.days.day, a.days.night, a.days.absent, a.days.leave, a.hours]),
  );
}

export async function buildPeriodReport(input: PeriodReportInput): Promise<Buffer> {
  const wb = await newWorkbook();
  salesSheet(wb, input);
  stockSheet(wb, input);
  attendanceSheet(wb, input);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
