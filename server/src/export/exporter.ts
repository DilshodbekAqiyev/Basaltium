// Builds the monthly .xlsx from the embedded original workbook: every style, size, merge, print
// setting and view comes from the template; only values and formulas are written.
import { newWorkbook } from './excel.js';
import { foldSortsIntoNk, type MonthReport } from '../domain/report.js';
import type { SettingsDto } from '../domain/types.js';
import { MONTHS_LATIN_LOWER } from '../domain/defaults.js';
import { RAW_SHEET_NAME } from './layout.js';
import { planProductSheet, planRawSheet } from './plan.js';
import { SheetBuilder } from './sheetCopy.js';
import { writeRawSheet } from './rawSheet.js';
import { writeProductSheet } from './productSheet.js';
import { TEMPLATE_BASE64 } from './templateData.js';

export function productSheetName(month: number): string {
  return `mahsulotlar ${MONTHS_LATIN_LOWER[month - 1]}`;
}

export function exportFileName(report: Pick<MonthReport, 'year' | 'month'>, lineName: string): string {
  const month = MONTHS_LATIN_LOWER[report.month - 1];
  return `${lineName.replace(/\s+/g, '_')}_ОЙЛИК_ХИСОБОТ_${month}_${report.year}.xlsx`;
}

export async function buildMonthWorkbook(fullReport: MonthReport, settings: SettingsDto): Promise<Buffer> {
  const report = foldSortsIntoNk(fullReport);
  const wb = await newWorkbook();
  await wb.xlsx.load(Buffer.from(TEMPLATE_BASE64, 'base64') as unknown as ArrayBuffer);
  const [tplRaw, tplProduct] = wb.worksheets;
  if (!tplRaw || !tplProduct) throw new Error('Shablon fayli buzilgan: varaqlar topilmadi');

  const rawPlan = planRawSheet(report);
  const productPlan = planProductSheet(report);
  const productName = productSheetName(report.month);

  const outRaw = wb.addWorksheet('__raw');
  const outProduct = wb.addWorksheet('__product');

  writeRawSheet(new SheetBuilder(tplRaw, outRaw), {
    report,
    settings,
    plan: rawPlan,
    productSheetName: productName,
    productGrandRow: productPlan.grandTotal.out,
  });
  writeProductSheet(new SheetBuilder(tplProduct, outProduct), {
    report,
    settings,
    plan: productPlan,
    rawRowOf: rawPlan.rowOf,
  });

  wb.removeWorksheet(tplRaw.id);
  wb.removeWorksheet(tplProduct.id);
  outRaw.name = RAW_SHEET_NAME;
  outProduct.name = productName;

  wb.calcProperties = { ...wb.calcProperties, fullCalcOnLoad: true };
  wb.views = wb.views?.length ? [{ ...wb.views[0], activeTab: 0, firstSheet: 0 }] : wb.views;
  wb.modified = new Date();
  wb.creator = 'Basaltium';
  wb.lastModifiedBy = 'Basaltium';

  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}
