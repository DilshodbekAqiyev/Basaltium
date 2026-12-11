import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildAttendanceSheet, buildAttendanceWorkbook, type AttendanceCellSource } from '../export/attendanceSheet.js';
import { DEFAULT_SETTINGS } from './defaults.js';
import { summarizePay, workerPay, workedHours, type PayMark } from './payroll.js';

const shifts = (day: number, night: number): PayMark[] => [
  ...Array.from({ length: day }, () => ({ status: 'day' as const, hours: 12 })),
  ...Array.from({ length: night }, () => ({ status: 'night' as const, hours: 12 })),
];
const none = { overtimeHours: 0, nightOvertimeHours: 0 };

// The figures below are the ones of the paper pay sheet "табел ИЧ" (September, 2nd brigade).
test('workerPay: 8 day and 7 night shifts at 22222 so\'m an hour give the brigadier row of the paper sheet', () => {
  const pay = workerPay(shifts(8, 7), { rate: 22222, ...none });
  assert.deepEqual([pay.baseHours, pay.nightHours], [180, 56]);
  assert.deepEqual([pay.basePay, pay.nightPay, pay.overtimePay, pay.total], [3999960, 622216, 0, 4622176]);
});

test('workerPay: the ordinary worker row at 19444 so\'m an hour', () => {
  const pay = workerPay(shifts(8, 7), { rate: 19444, ...none });
  assert.deepEqual([pay.basePay, pay.nightPay, pay.total, pay.fund], [3499920, 544432, 4044352, 3499920]);
});

test('workerPay: a worker who missed hours of some day shifts is paid for the hours worked (156 h)', () => {
  const marks: PayMark[] = [...shifts(5, 7), { status: 'day', hours: 0 }, { status: 'day', hours: 6 }, { status: 'day', hours: 6 }];
  const pay = workerPay(marks, { rate: 19444, ...none });
  assert.deepEqual([pay.baseHours, pay.nightHours], [156, 56]);
  assert.deepEqual([pay.basePay, pay.nightPay, pay.total], [3033264, 544432, 3577696]);
});

test('workedHours: shorter shifts count their own hours, a short night shift gives fewer night hours', () => {
  const marks: PayMark[] = [
    { status: 'day', hours: 6 },
    { status: 'night', hours: 5 },
    { status: 'absent', hours: 0 },
    { status: 'leave', hours: 0 },
  ];
  assert.deepEqual(workedHours(marks), { baseHours: 11, nightHours: 5 });
});

test('workerPay: overtime is paid at the rate and night overtime at one and a half times the rate', () => {
  const pay = workerPay([], { rate: 10000, overtimeHours: 3, nightOvertimeHours: 2 });
  assert.equal(pay.overtimePay, 3 * 10000 + 2 * 10000 * 1.5);
  assert.equal(pay.total, 60000);
  assert.equal(pay.basePay, 0);
});

test('summarizePay: the fund, the total, the extra pay and the part paid from the fund', () => {
  const a = workerPay(shifts(8, 7), { rate: 20000, ...none });
  const b = workerPay(shifts(15, 0), { rate: 10000, overtimeHours: 2, nightOvertimeHours: 0 });
  const summary = summarizePay([a, b]);
  assert.equal(summary.fund, 20000 * 180 + 10000 * 180);
  assert.equal(summary.total, a.total + b.total);
  assert.equal(summary.extra, a.nightPay + b.overtimePay);
  assert.equal(summary.fromFund, a.basePay + b.basePay);
  assert.equal(summary.total - summary.extra, summary.fromFund, 'total minus the extra pay is what the fund pays');
});

async function cellTexts(buffer: Buffer): Promise<string[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const text: string[] = [];
  workbook.worksheets[0].eachRow((row) => row.eachCell((cell) => text.push(String(cell.value ?? ''))));
  return text;
}

test('the pay sheet: approval block, title, pay columns and the four fund lines reach the Excel file', async () => {
  const marks: Record<number, AttendanceCellSource> = { 1: { status: 'day', hours: 12 }, 2: { status: 'night', hours: 12 } };
  const pay = workerPay(Object.values(marks), { rate: 20000, ...none });
  const sheet = buildAttendanceSheet(2, 2026, 9, 30, [{ fullName: 'Test Ishchi', position: 'Оператор', marks, pay }], ['Бригада бошлиғи: ____'], {
    approval: DEFAULT_SETTINGS.texts.attendanceApproval,
    title: DEFAULT_SETTINGS.texts.attendancePayTitle,
  });
  assert.equal(sheet.pay?.title, '2-бригада ишчи ходимларига Сентябр ойи учун иш ҳақи тўлаш');
  assert.equal(sheet.pay?.approval.at(-1), '"____" _______________2026 й.');
  assert.equal(sheet.pay?.summary.total, pay.total);

  const text = await cellTexts(await buildAttendanceWorkbook(sheet));
  for (const needle of ['Тасдиқлайман', 'ТАБЕЛИ', 'Асос иш ҳақи', 'Тунги устама', 'Ойлик фонд', 'Жами тўланадиган пул', 'Қўшимча тўланадиган ҳақ', 'Ойлик фонд ҳисобидан']) {
    assert.ok(text.includes(needle), `${needle} is on the pay sheet`);
  }
  assert.ok(text.includes(String(pay.total)), 'the worker total is written as a number');
});

test('the plain attendance sheet carries no pay at all', async () => {
  const marks: Record<number, AttendanceCellSource> = { 1: { status: 'day', hours: 12 } };
  const sheet = buildAttendanceSheet(1, 2026, 9, 30, [{ fullName: 'Test Ishchi', position: '', marks }], []);
  assert.equal(sheet.pay, null);
  const text = await cellTexts(await buildAttendanceWorkbook(sheet));
  assert.equal(text.some((t) => t.includes('иш ҳақи') || t.includes('фонд')), false);
});
