// Attendance sheet (ТАБЕЛ) of one brigade and month, laid out like the paper sheet: a row per worker, a column per day
// (К / Т = came on the day / night shift, Й = did not come, Ж = leave), totals at the right and signature lines below.
// For those who may see wages (the pay sheet "табел ИЧ") the same sheet also carries the approval block, the pay columns
// and the fund lines. The same model feeds the Excel file and the in-app print page, so the two always match.
import { newWorkbook } from './excel.js';
import { DEFAULT_SHIFT_HOURS, type AttendanceStatus } from '../domain/types.js';
import { summarizePay, type PaySummary, type WorkerPay } from '../domain/payroll.js';

export interface AttendanceCellSource {
  status: AttendanceStatus;
  hours: number;
}

export interface AttendanceWorkerSource {
  fullName: string;
  position: string;
  /** Keyed by day of the month. */
  marks: Record<number, AttendanceCellSource>;
  /** Present only for readers who may see wages. */
  pay?: WorkerPay;
}

export interface AttendanceSheetRow {
  number: number;
  fullName: string;
  position: string;
  /** One text per day: '' = day off, К/Т (with the hours when not a full shift), Й, Ж. */
  cells: string[];
  days: number;
  hours: number;
  nightDays: number;
  absent: number;
  leave: number;
  pay: WorkerPay | null;
}

/** What the pay sheet adds to the attendance sheet. */
export interface AttendancePayBlock {
  /** The approval lines at the top right ("Тасдиқлайман", the director, the date). */
  approval: string[];
  /** The line above "ТАБЕЛИ" ("2-бригада ишчи ходимларига Сентябр ойи учун иш ҳақи тўлаш"). */
  title: string;
  summary: PaySummary;
}

export interface AttendanceSheet {
  title: string;
  days: number;
  rows: AttendanceSheetRow[];
  legend: string;
  signatures: string[];
  /** Null for readers who may not see wages: the sheet is then the plain attendance sheet. */
  pay: AttendancePayBlock | null;
}

/** The texts of the pay sheet, from the Settings page. */
export interface AttendancePayTexts {
  approval: readonly string[];
  title: string;
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
/** Month names as they stand before "ойи" in the pay title (the paper sheet writes "Сентябр ойи"). */
const MONTHS_BEFORE_OYI = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябр', 'Октябр', 'Ноябр', 'Декабр'];
const CODES: Record<AttendanceStatus, string> = { day: 'К', night: 'Т', absent: 'Й', leave: 'Ж' };
const LEGEND = 'К — кундузги смена, Т — тунги смена, Й — келмади, Ж — жавоб сўради. Соат 12 дан фарқ қилса, ҳарф ёнида ёзилади (масалан К8).';
const SHEET_WORD = 'ТАБЕЛИ';

function cellText(cell: AttendanceCellSource | undefined): string {
  if (!cell) return '';
  const worked = cell.status === 'day' || cell.status === 'night';
  return worked && cell.hours !== DEFAULT_SHIFT_HOURS ? `${CODES[cell.status]}${cell.hours}` : CODES[cell.status];
}

/** `signatures` are the lines of the Settings page; empty ones are dropped. `payTexts` is given to readers who may see wages. */
export function buildAttendanceSheet(
  brigade: number,
  year: number,
  month: number,
  days: number,
  workers: readonly AttendanceWorkerSource[],
  signatures: readonly string[],
  payTexts?: AttendancePayTexts,
): AttendanceSheet {
  const rows = workers.map((w, index): AttendanceSheetRow => {
    const cells = Array.from({ length: days }, (_, i) => w.marks[i + 1]);
    const worked = cells.filter((c): c is AttendanceCellSource => c?.status === 'day' || c?.status === 'night');
    return {
      number: index + 1,
      fullName: w.fullName,
      position: w.position,
      cells: cells.map(cellText),
      days: worked.length,
      hours: worked.reduce((sum, c) => sum + c.hours, 0),
      nightDays: worked.filter((c) => c.status === 'night').length,
      absent: cells.filter((c) => c?.status === 'absent').length,
      leave: cells.filter((c) => c?.status === 'leave').length,
      pay: w.pay ?? null,
    };
  });
  const payRows = rows.flatMap((r) => (r.pay ? [r.pay] : []));
  const pay: AttendancePayBlock | null = payTexts
    ? {
        approval: payTexts.approval.map((line) => line.replaceAll('{year}', String(year))).filter((line) => line.trim() !== ''),
        title: payTexts.title.replaceAll('{brigade}', String(brigade)).replaceAll('{month}', MONTHS_BEFORE_OYI[month - 1] ?? ''),
        summary: summarizePay(payRows),
      }
    : null;
  return {
    title: `${brigade}-бригада ишчи ходимлари ТАБЕЛИ — ${MONTHS[month - 1]} ${year}`,
    days,
    rows,
    legend: LEGEND,
    signatures: signatures.filter((s) => s.trim() !== ''),
    pay,
  };
}

const FONT = 'Times New Roman';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } as const;
const TOTAL_HEADERS = ['Иш куни', 'Жами соат', 'Тунги смена', 'Келмади', 'Жавоб'];
const PAY_HEADERS = ['Асос. иш соати', 'Тунги иш соати', 'Қўш. иш соати', 'Тун. қўш. иш соати', '1 соатлик иш ҳақи', 'Асос иш ҳақи', 'Тунги устама', 'Қўшимча ҳақ', 'Жами'];
const SUMMARY_LABELS = ['Ойлик фонд', 'Жами тўланадиган пул', 'Қўшимча тўланадиган ҳақ', 'Ойлик фонд ҳисобидан'] as const;
const FIXED_COLUMNS = 3;
const DAY_COLUMN_WIDTH = 4.6;
const PAY_COLUMN_WIDTH = 14;
const MAX_TEXT_WIDTH = 60;
const CHAR_WIDTH = 1.15;
const MONEY_FORMAT = '#,##0';
const APPROVAL_COLUMNS = 8;
const SUMMARY_VALUE_COLUMNS = 4;

function fitWidth(minimum: number, texts: readonly string[]): number {
  const longest = texts.reduce((max, t) => Math.max(max, t.length), 0);
  return Math.min(MAX_TEXT_WIDTH, Math.max(minimum, Math.ceil(longest * CHAR_WIDTH) + 2));
}

/** The values of one worker's row after the day columns: the five attendance totals, then the nine pay columns when present. */
function totalValues(row: AttendanceSheetRow, withPay: boolean): (number | string)[] {
  const totals: (number | string)[] = [row.days, row.hours, row.nightDays, row.absent || '', row.leave || ''];
  const p = row.pay;
  if (!withPay || !p) return totals;
  return [...totals, p.baseHours, p.nightHours, p.overtimeHours || '', p.nightOvertimeHours || '', p.rate, p.basePay, p.nightPay, p.overtimePay, p.total];
}

export async function buildAttendanceWorkbook(sheet: AttendanceSheet): Promise<Buffer> {
  const workbook = await newWorkbook();
  const ws = workbook.addWorksheet('Табел', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
  });
  const pay = sheet.pay;
  const totalHeaders = pay ? [...TOTAL_HEADERS, ...PAY_HEADERS] : TOTAL_HEADERS;
  const lastColumn = FIXED_COLUMNS + sheet.days + totalHeaders.length;
  const firstTotalColumn = FIXED_COLUMNS + sheet.days + 1;
  const firstPayColumn = firstTotalColumn + TOTAL_HEADERS.length;

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = fitWidth(24, sheet.rows.map((r) => r.fullName));
  ws.getColumn(3).width = fitWidth(18, sheet.rows.map((r) => r.position));
  for (let c = FIXED_COLUMNS + 1; c <= FIXED_COLUMNS + sheet.days; c += 1) ws.getColumn(c).width = DAY_COLUMN_WIDTH;
  for (let c = firstTotalColumn; c <= lastColumn; c += 1) ws.getColumn(c).width = pay && c >= firstPayColumn ? PAY_COLUMN_WIDTH : 11;

  let top = 1;
  if (pay) {
    // The approval block stands at the top right, the title and the word ТАБЕЛИ are centred above the table.
    pay.approval.forEach((line) => {
      ws.mergeCells(top, lastColumn - APPROVAL_COLUMNS + 1, top, lastColumn);
      const cell = ws.getCell(top, lastColumn - APPROVAL_COLUMNS + 1);
      cell.value = line;
      cell.font = { name: FONT, size: 11, bold: true };
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
      top += 1;
    });
    top += 1;
    [pay.title, SHEET_WORD].forEach((line) => {
      ws.mergeCells(top, 1, top, lastColumn);
      const cell = ws.getCell(top, 1);
      cell.value = line;
      cell.font = { name: FONT, size: 14, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(top).height = 22;
      top += 1;
    });
  } else {
    ws.mergeCells(top, 1, top, lastColumn);
    const title = ws.getCell(top, 1);
    title.value = sheet.title;
    title.font = { name: FONT, size: 14, bold: true };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(top).height = 24;
    top += 1;
  }

  const headerRow = top + 1;
  const headerValues = ['№', 'Ф.И.О.', 'Лавозими', ...Array.from({ length: sheet.days }, (_, i) => i + 1), ...totalHeaders];
  const header = ws.getRow(headerRow);
  headerValues.forEach((value, i) => {
    const cell = header.getCell(i + 1);
    cell.value = value;
    cell.font = { name: FONT, size: 10, bold: true };
    cell.fill = YELLOW;
    cell.border = BORDERS;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  header.height = 32;

  sheet.rows.forEach((row, index) => {
    const excelRow = ws.getRow(headerRow + 1 + index);
    const values = [row.number, row.fullName, row.position, ...row.cells, ...totalValues(row, pay !== null)];
    values.forEach((value, i) => {
      const cell = excelRow.getCell(i + 1);
      cell.value = value;
      cell.font = { name: FONT, size: 10, bold: i >= FIXED_COLUMNS + sheet.days };
      cell.border = BORDERS;
      cell.alignment = { horizontal: i === 1 || i === 2 ? 'left' : 'center', vertical: 'middle', wrapText: false };
      if (pay && i >= firstPayColumn + 3) cell.numFmt = MONEY_FORMAT;
    });
  });

  const legendRow = headerRow + 2 + sheet.rows.length;
  ws.mergeCells(legendRow, 1, legendRow, lastColumn);
  ws.getCell(legendRow, 1).value = sheet.legend;
  ws.getCell(legendRow, 1).font = { name: FONT, size: 9, italic: true };

  let next = legendRow + 2;
  if (pay) {
    const { fund, total, extra, fromFund } = pay.summary;
    [fund, total, extra, fromFund].forEach((amount, i) => {
      ws.mergeCells(next, 2, next, 3);
      const label = ws.getCell(next, 2);
      label.value = SUMMARY_LABELS[i];
      label.font = { name: FONT, size: 11, bold: true };
      ws.mergeCells(next, 4, next, 3 + SUMMARY_VALUE_COLUMNS);
      const value = ws.getCell(next, 4);
      value.value = amount;
      value.numFmt = MONEY_FORMAT;
      value.font = { name: FONT, size: 11, bold: true };
      value.alignment = { horizontal: 'right' };
      next += 1;
    });
    next += 1;
  }

  sheet.signatures.forEach((text, i) => {
    const cell = ws.getCell(next + i * 2, 2);
    cell.value = text;
    cell.font = { name: FONT, size: 11, bold: true };
  });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
