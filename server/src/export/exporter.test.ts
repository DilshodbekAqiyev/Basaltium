import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { computeMonthReport } from '../domain/report.js';
import { buildMonthWorkbook } from './exporter.js';
import { fixtureInput, fixtureSettings } from './testFixtures.js';

async function load(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  return wb;
}

const resultOf = (cell: ExcelJS.Cell): unknown =>
  typeof cell.value === 'object' && cell.value !== null && 'result' in cell.value ? cell.value.result : cell.value;

test('export: default catalog keeps template geometry and writes values', async () => {
  const report = computeMonthReport(fixtureInput());
  const wb = await load(await buildMonthWorkbook(report, fixtureSettings));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['xomashyo', 'mahsulotlar noyabr']);
  const raw = wb.getWorksheet('xomashyo')!;
  const prod = wb.getWorksheet('mahsulotlar noyabr')!;
  assert.equal(raw.getCell('B7').value, 'Базальтовый Щебень');
  assert.equal(raw.getCell('A11').value, 'ЖАМИ:');
  assert.equal(raw.getCell('B27').value, fixtureSettings.texts.rawSignatures[0]);
  assert.equal(resultOf(raw.getCell('L7')), report.rawSections[0].rows[0].total);
  assert.equal(prod.getCell('A20').value, 'ХАММАСИ:');
  assert.ok(Math.abs(Number(resultOf(prod.getCell('I20'))) - report.producedTons) < 1e-6);
  assert.equal((raw.getCell('G7').value as ExcelJS.CellFormulaValue).formula, "'mahsulotlar noyabr'!$I$20");
  assert.equal(raw.getCell('R4').value, null, 'November has no day 31');
  assert.equal(raw.getRow(25).hidden, true, 'diesel row stays hidden');
  assert.equal(raw.pageSetup.printArea, 'A1:F28');
  assert.equal(prod.pageSetup.printArea, 'A1:U25');
});

test('export: a grade with no stock, production or sales is not written to the products sheet', async () => {
  const baseline = computeMonthReport(fixtureInput());
  const input = fixtureInput();
  input.products.push({ ...input.products[0], id: 'idle', name: 'Ishlatilmagan marka', density: 999, order: 500 });
  const wb = await load(await buildMonthWorkbook(computeMonthReport(input), fixtureSettings));
  const prod = wb.getWorksheet('mahsulotlar noyabr')!;
  const names = [...Array(40).keys()].map((r) => prod.getCell(`B${r + 1}`).value);
  assert.ok(!names.includes('Ishlatilmagan marka'), 'idle grade is left out');
  assert.equal(prod.getCell('A20').value, 'ХАММАСИ:', 'grand total row did not move');
  assert.ok(Math.abs(Number(resultOf(prod.getCell('I20'))) - baseline.producedTons) < 1e-6);
});

test('export: extra and removed items shift rows, formulas and merges consistently', async () => {
  const input = fixtureInput(2026, 2);
  const chem = input.raws.find((r) => r.section === 'chemical')!;
  for (let i = 0; i < 3; i += 1) input.raws.push({ ...chem, id: `extra${i}`, name: `Қўшимча ${i}`, order: 100 + i, allocate: false });
  input.raws.push({ ...input.raws[0], id: 'stone5', name: 'Тош 5', order: 50, allocate: false });
  input.products = input.products.filter((p) => p.id !== 'prod9');
  const report = computeMonthReport(input);
  const wb = await load(await buildMonthWorkbook(report, fixtureSettings));
  const raw = wb.getWorksheet('xomashyo')!;
  const prod = wb.getWorksheet('mahsulotlar fevral')!;

  // stone section now has 5 rows (7..11) → subtotal at 12, shared norm merged D7:D11
  assert.equal(raw.getCell('A12').value, 'ЖАМИ:');
  assert.ok(raw.getCell('D11').isMerged && raw.getCell('D7').isMerged);
  const signatureRow = [...Array(60).keys()].find((r) => raw.getCell(`B${r + 1}`).value === fixtureSettings.texts.rawSignatures[0])! + 1;
  assert.equal(raw.pageSetup.printArea, `A1:F${signatureRow + 1}`);
  // nk section lost a product: grand total moves up one row
  const grandRow = [...Array(40).keys()].map((r) => r + 1).find((r) => prod.getCell(`A${r}`).value === 'ХАММАСИ:')!;
  assert.equal(grandRow, 19);
  assert.equal((raw.getCell('G7').value as ExcelJS.CellFormulaValue).formula, `'mahsulotlar fevral'!$I$${grandRow}`);
  assert.equal(raw.getCell('R4').value, null);
  // Blocks are R (day 31), W (30), AB (29), AG (28): February 2026 has 28 days.
  assert.equal(raw.getCell('W4').value, null);
  assert.equal(raw.getCell('AB4').value, null);
  assert.deepEqual(raw.getCell('AG4').value, new Date(Date.UTC(2026, 1, 28)));
});
