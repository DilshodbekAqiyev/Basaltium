// Attendance sheet (ТАБЕЛ) of one brigade and month, laid out like the paper sheet: a row per worker, a column per day
// (К / Т = came on the day / night shift, Й = did not come, Ж = leave), totals at the right and signature lines below.
// The same model feeds the Excel file and the in-app print page, so the two always match.
import ExcelJS from 'exceljs';
import { DEFAULT_SHIFT_HOURS, type AttendanceStatus } from '../domain/types.js';

export interface AttendanceCellSource {
  status: AttendanceStatus;
  hours: number;
}

export interface AttendanceWorkerSource {
  fullName: string;
  position: string;
  /** Keyed by day of the month. */
  marks: Record<number, AttendanceCellSource>;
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
}

export interface AttendanceSheet {
  title: string;
  days: number;
  rows: AttendanceSheetRow[];
  legend: string;
  signatures: string[];
}

export const ATTENDANCE_SIGNATURES = [
  'Бригада бошлиғи: ______________________',
  'Кадрлар бўлими бошлиғи: ______________________',
  'Ишлаб чиқариш директори: ______________________',
];

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const CODES: Record<AttendanceStatus, string> = { day: 'К', night: 'Т', absent: 'Й', leave: 'Ж' };
const LEGEND = 'К — кундузги смена, Т — тунги смена, Й — келмади, Ж — жавоб сўради. Соат 12 дан фарқ қилса, ҳарф ёнида ёзилади (масалан К8).';

function cellText(cell: AttendanceCellSource | undefined): string {
  if (!cell) return '';
  const worked = cell.status === 'day' || cell.status === 'night';
  return worked && cell.hours !== DEFAULT_SHIFT_HOURS ? `${CODES[cell.status]}${cell.hours}` : CODES[cell.status];
}

export function buildAttendanceSheet(brigade: number, year: number, month: number, days: number, workers: readonly AttendanceWorkerSource[]): AttendanceSheet {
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
    };
  });
  return { title: `${brigade}-бригада ишчи ходимлари ТАБЕЛИ — ${MONTHS[month - 1]} ${year}`, days, rows, legend: LEGEND, signatures: ATTENDANCE_SIGNATURES };
}

const FONT = 'Times New Roman';
const THIN = { style: 'thin', color: { argb: 'FF000000' } } as const;
const BORDERS = { top: THIN, left: THIN, right: THIN, bottom: THIN };
const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } as const;
const TOTAL_HEADERS = ['Иш куни', 'Жами соат', 'Тунги смена', 'Келмади', 'Жавоб'];
const FIXED_COLUMNS = 3;
const DAY_COLUMN_WIDTH = 4.6;
const MAX_TEXT_WIDTH = 60;
const CHAR_WIDTH = 1.15;

function fitWidth(minimum: number, texts: readonly string[]): number {
  const longest = texts.reduce((max, t) => Math.max(max, t.length), 0);
  return Math.min(MAX_TEXT_WIDTH, Math.max(minimum, Math.ceil(longest * CHAR_WIDTH) + 2));
}

export async function buildAttendanceWorkbook(sheet: AttendanceSheet): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('Табел', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
  });
  const lastColumn = FIXED_COLUMNS + sheet.days + TOTAL_HEADERS.length;

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = fitWidth(24, sheet.rows.map((r) => r.fullName));
  ws.getColumn(3).width = fitWidth(18, sheet.rows.map((r) => r.position));
  for (let c = FIXED_COLUMNS + 1; c <= FIXED_COLUMNS + sheet.days; c += 1) ws.getColumn(c).width = DAY_COLUMN_WIDTH;
  for (let c = FIXED_COLUMNS + sheet.days + 1; c <= lastColumn; c += 1) ws.getColumn(c).width = 11;

  ws.mergeCells(1, 1, 1, lastColumn);
  const title = ws.getCell(1, 1);
  title.value = sheet.title;
  title.font = { name: FONT, size: 14, bold: true };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 24;

  const headerValues = ['№', 'Ф.И.О.', 'Лавозими', ...Array.from({ length: sheet.days }, (_, i) => i + 1), ...TOTAL_HEADERS];
  const header = ws.getRow(3);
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
    const excelRow = ws.getRow(4 + index);
    const values = [row.number, row.fullName, row.position, ...row.cells, row.days, row.hours, row.nightDays, row.absent || '', row.leave || ''];
    values.forEach((value, i) => {
      const cell = excelRow.getCell(i + 1);
      cell.value = value;
      cell.font = { name: FONT, size: 10, bold: i >= FIXED_COLUMNS + sheet.days };
      cell.border = BORDERS;
      cell.alignment = { horizontal: i === 1 || i === 2 ? 'left' : 'center', vertical: 'middle', wrapText: false };
    });
  });

  const legendRow = 5 + sheet.rows.length;
  ws.mergeCells(legendRow, 1, legendRow, lastColumn);
  ws.getCell(legendRow, 1).value = sheet.legend;
  ws.getCell(legendRow, 1).font = { name: FONT, size: 9, italic: true };

  sheet.signatures.forEach((text, i) => {
    const cell = ws.getCell(legendRow + 2 + i * 2, 2);
    cell.value = text;
    cell.font = { name: FONT, size: 11, bold: true };
  });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
