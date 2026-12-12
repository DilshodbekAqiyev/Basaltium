// Shift schedule workbook ("иш графиги"): one row per core brigade, one column per day.
// К = day shift, Т = night shift, Д = day off (red). Built to print on one landscape A4 page.
import { newWorkbook } from './excel.js';
import { daysInMonth, isoDate } from '../domain/time.js';
import { BRIGADE_NUMBERS, type BrigadeNumber, type Shift } from '../domain/types.js';

export interface ScheduleExportInput {
  year: number;
  month: number;
  assignments: { date: string; shift: Shift; brigade: BrigadeNumber }[];
  /** Company name shown in the title, e.g. «"Сурхон Сендвич" МЧЖ». */
  companyName: string;
  /** Highlighted day column when it falls inside the month (plant-local date). */
  today: string;
}

/** Uzbek Cyrillic month names as written in the schedule title (without the Russian soft sign). */
const MONTHS_UZ_CYRILLIC = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

const DAY = 'К';
const NIGHT = 'Т';
const OFF = 'Д';
const RED = 'FFE03C3C';
const GREEN = 'FF5BA542';
const BORDER = { style: 'thin', color: { argb: RED } } as const;
const FONT = 'Times New Roman';

/** What one brigade does on one day: Т, К, Д, or both letters when it holds both shifts. */
export function scheduleCell(assignments: ScheduleExportInput['assignments'], date: string, brigade: BrigadeNumber): string {
  const worked = assignments.filter((a) => a.date === date && a.brigade === brigade);
  const day = worked.some((a) => a.shift === 'day');
  const night = worked.some((a) => a.shift === 'night');
  if (day && night) return `${DAY}${NIGHT}`;
  return day ? DAY : night ? NIGHT : OFF;
}

export function scheduleTitle(input: Pick<ScheduleExportInput, 'year' | 'month' | 'companyName'>): string {
  const month = MONTHS_UZ_CYRILLIC[input.month - 1];
  return `${input.companyName} ишлаб чиқариш бригадаларининг ${input.year} йил ${month} ойи иш графиги`;
}

export async function buildScheduleWorkbook(input: ScheduleExportInput): Promise<Buffer> {
  const days = daysInMonth(input.year, input.month);
  const lastColumn = days + 1;
  const wb = await newWorkbook();
  const ws = wb.addWorksheet('иш графиги', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    views: [{ showGridLines: false }],
  });
  ws.getColumn(1).width = 16;
  for (let c = 2; c <= lastColumn; c += 1) ws.getColumn(c).width = 4.6;

  ws.mergeCells(1, 1, 1, lastColumn);
  const title = ws.getCell(1, 1);
  title.value = scheduleTitle(input);
  title.font = { name: FONT, bold: true, size: 14 };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  title.border = { top: BORDER, left: BORDER, right: BORDER, bottom: BORDER };
  ws.getRow(1).height = 30;

  const dates = Array.from({ length: days }, (_, i) => isoDate(input.year, input.month, i + 1));
  const header = ws.getRow(2);
  header.height = 24;
  ws.getCell(2, 1).border = { top: BORDER, left: BORDER, right: BORDER, bottom: BORDER };
  dates.forEach((date, i) => {
    const cell = ws.getCell(2, i + 2);
    cell.value = i + 1;
    cell.font = { name: FONT, bold: true, size: 12, color: { argb: date === input.today ? 'FFFFFFFF' : 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { top: BORDER, left: BORDER, right: BORDER, bottom: BORDER };
    if (date === input.today) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
  });

  BRIGADE_NUMBERS.forEach((brigade, r) => {
    const row = ws.getRow(r + 3);
    row.height = 26;
    const label = ws.getCell(r + 3, 1);
    label.value = `${brigade}- Бригада`;
    label.font = { name: FONT, bold: true, size: 12 };
    label.alignment = { horizontal: 'center', vertical: 'middle' };
    label.border = { top: BORDER, left: BORDER, right: BORDER, bottom: BORDER };
    dates.forEach((date, i) => {
      const value = scheduleCell(input.assignments, date, brigade);
      const cell = ws.getCell(r + 3, i + 2);
      cell.value = value;
      cell.font = { name: FONT, bold: value === OFF, size: 13, color: { argb: value === OFF ? RED : 'FF000000' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = { top: BORDER, left: BORDER, right: BORDER, bottom: BORDER };
    });
  });

  const legendRow = BRIGADE_NUMBERS.length + 4;
  ws.mergeCells(legendRow, 1, legendRow, lastColumn);
  const legend = ws.getCell(legendRow, 1);
  legend.value = `${DAY} — кундузги смена, ${NIGHT} — кечки смена, ${OFF} — дам олиш`;
  legend.font = { name: FONT, italic: true, size: 10 };
  legend.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.pageSetup.printArea = `A1:${ws.getCell(legendRow, lastColumn).address}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
