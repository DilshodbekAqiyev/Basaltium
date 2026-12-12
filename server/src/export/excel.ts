import type ExcelJS from 'exceljs';

/**
 * ExcelJS takes seconds to load, and every request on a cold serverless instance paid for it
 * even though only the Excel downloads use it. It is loaded on the first export instead.
 */
export async function newWorkbook(): Promise<ExcelJS.Workbook> {
  const { default: Excel } = await import('exceljs');
  return new Excel.Workbook();
}
