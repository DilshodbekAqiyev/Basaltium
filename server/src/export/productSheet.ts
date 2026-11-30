// Fills the "mahsulotlar <oy>" (finished products) sheet.
import type { MonthReport, ProductRow, ProductTotals } from '../domain/report.js';
import { MAX_ALLOCATION_COLUMNS, type SettingsDto } from '../domain/types.js';
import { MONTHS_CYRILLIC_TITLE, MONTHS_CYRILLIC_UPPER } from '../domain/defaults.js';
import { PRODUCT_FIRST_DAY_COL, PRODUCT_TEMPLATE, RAW_SHEET_NAME, blockSumFormula, columnLetter, dayColumn, estimateNameHeight, sumRowsFormula } from './layout.js';
import { fixedRowMap, type ProductPlan } from './plan.js';
import { applyMerges, templateMerges } from './merges.js';
import { tidy, type SheetBuilder } from './sheetCopy.js';

export interface ProductSheetContext {
  report: MonthReport;
  settings: SettingsDto;
  plan: ProductPlan;
  rawRowOf: Map<string, number>;
}

const ALLOCATION_COLS = Array.from({ length: MAX_ALLOCATION_COLUMNS }, (_, i) => columnLetter(13 + i)); // M..U
const BRIGADE_COLS = ['AC', 'AD', 'AE', 'AF'];
const TOTAL_COLS = ['H', 'I', 'J', 'K', 'X', 'Y', 'Z', 'AB', ...BRIGADE_COLS];

export function writeProductSheet(b: SheetBuilder, ctx: ProductSheetContext): void {
  const { plan } = ctx;
  b.copyFrame(`A1:U${plan.printAreaLastRow}`);

  for (const h of plan.header) b.copyRow(h.tpl, h.out, 'constants');
  for (const section of plan.sections) {
    for (const row of section.rows) b.copyRow(row.tpl, row.out, 'none');
    b.copyRow(section.subtotal.tpl, section.subtotal.out, 'strings');
  }
  b.copyRow(plan.spacer.tpl, plan.spacer.out, 'none');
  b.copyRow(plan.grandTotal.tpl, plan.grandTotal.out, 'strings');
  for (const t of plan.trailing) b.copyRow(t.tpl, t.out, t.tpl <= PRODUCT_TEMPLATE.lastValueRow ? 'strings' : 'none');

  const fixed = fixedRowMap([
    ...plan.header,
    ...plan.sections.map((s) => s.subtotal),
    plan.spacer,
    plan.grandTotal,
    ...plan.trailing,
  ]);
  applyMerges(b.out, templateMerges(b.tpl), fixed, () => null);

  writeHeader(b, ctx);
  let numberL = 1;
  for (const section of plan.sections) {
    section.rows.forEach((planned, index) => {
      writeItemRow(b, ctx, planned.out, planned.tpl, planned.item, index + 1, numberL);
      numberL += 1;
    });
    const totals = ctx.report.productSections.find((s) => s.section === section.section)!.subtotal;
    const rows = section.rows.map((r) => r.out);
    writeTotals(b, ctx, section.subtotal.out, totals, (col) => sumRowsFormula(col, rows));
  }
  const subRows = plan.sections.map((s) => s.subtotal.out);
  writeTotals(b, ctx, plan.grandTotal.out, ctx.report.productGrandTotal, (col) =>
    subRows.map((r) => `${col}${r}`).join('+'),
  );

  const { productSignatures, productSignaturesRight } = ctx.settings.texts;
  plan.signatureRows.forEach((row, i) => {
    b.set(`A${row}`, productSignatures[i] ?? null);
    b.set(`M${row}`, productSignaturesRight[i] ?? null);
  });
}

function writeHeader(b: SheetBuilder, { report, settings }: ProductSheetContext): void {
  const { texts, warehouse, brigades } = settings;
  const title = `${texts.lineName} ${report.year}-йил ${MONTHS_CYRILLIC_TITLE[report.month - 1]} ойида ишлаб чикарилган тайёр махсулотлар ХИСОБОТИ. `;
  b.set('A1', title);
  b.set('L1', title);
  b.set('G1', texts.productApproveWord);
  b.set('G2', texts.productApproverLine);
  b.set('Q2', texts.productApproveWord);
  b.set('Q3', texts.productApproverLineRight);
  ALLOCATION_COLS.forEach((col, i) => b.set(`${col}4`, report.allocationItems[i]?.name ?? null));
  b.set('X4', warehouse.productHeader);
  b.set('AB4', `${MONTHS_CYRILLIC_UPPER[report.month - 1]} ИШЛАБ ЧИКАРИШ`);
  brigades.forEach((brigade, i) => b.set(`${BRIGADE_COLS[i]}5`, `жами ${brigade.code}`));
  for (let day = 31; day >= 1; day -= 1) {
    const col = dayColumn(PRODUCT_FIRST_DAY_COL, day, 0);
    b.set(`${columnLetter(col)}4`, day <= report.days ? new Date(Date.UTC(report.year, report.month - 1, day)) : null);
    b.set(`${columnLetter(col)}5`, warehouse.productCode);
    brigades.forEach((brigade, i) => b.set(`${columnLetter(col + i + 1)}5`, brigade.code));
  }
}

function writeItemRow(
  b: SheetBuilder,
  ctx: ProductSheetContext,
  r: number,
  tplRow: number,
  row: ProductRow,
  number: number,
  numberL: number,
): void {
  const { item } = row;
  const grand = ctx.plan.grandTotal.out;
  if (b.tpl.getCell(`B${tplRow}`).value !== item.name) {
    const height = estimateNameHeight(item.name, b.tpl.getRow(tplRow).height, 22);
    if (height > (b.tpl.getRow(tplRow).height ?? 0)) b.out.getRow(r).height = height;
  }
  b.set(`A${r}`, number);
  b.set(`B${r}`, item.name);
  b.set(`C${r}`, item.length);
  b.set(`D${r}`, item.width);
  b.set(`E${r}`, item.thickness);
  b.set(`F${r}`, item.density);
  b.set(`G${r}`, item.perPack);
  b.formula(`H${r}`, `+Z${r}`, tidy(row.packs));
  b.formula(`I${r}`, `+K${r}*F${r}/1000`, tidy(row.tons));
  b.formula(`J${r}`, `+C${r}*D${r}/1000000*G${r}*H${r}`, tidy(row.m2));
  b.formula(`K${r}`, `+C${r}*D${r}*E${r}*G${r}*H${r}/1000000000`, tidy(row.m3));
  b.set(`L${r}`, numberL);
  ctx.report.allocationItems.forEach((raw, i) => {
    const rawRow = ctx.rawRowOf.get(raw.id);
    if (rawRow === undefined) return;
    b.formula(
      `${ALLOCATION_COLS[i]}${r}`,
      `IFERROR((I${r}/$I$${grand})*${RAW_SHEET_NAME}!$F$${rawRow},0)`,
      tidy(row.allocations[i]),
    );
  });
  b.number(`X${r}`, row.opening === 0 ? null : tidy(row.opening));
  b.formula(`Y${r}`, blockSumFormula(PRODUCT_FIRST_DAY_COL, 0, r), tidy(row.sales));
  b.formula(`Z${r}`, `+X${r}+AB${r}-Y${r}`, tidy(row.closing));
  b.formula(`AB${r}`, `SUM(AC${r}:AF${r})`, tidy(row.produced));
  BRIGADE_COLS.forEach((col, i) =>
    b.formula(`${col}${r}`, blockSumFormula(PRODUCT_FIRST_DAY_COL, i + 1, r), tidy(row.byBrigade[i])),
  );
  row.days.forEach((cells, dayIndex) => {
    cells.forEach((value, sub) => {
      b.number(`${columnLetter(dayColumn(PRODUCT_FIRST_DAY_COL, dayIndex + 1, sub))}${r}`, value);
    });
  });
}

function writeTotals(
  b: SheetBuilder,
  ctx: ProductSheetContext,
  r: number,
  totals: ProductTotals,
  formulaFor: (col: string) => string,
): void {
  const values: Record<string, number> = {
    H: totals.packs,
    I: totals.tons,
    J: totals.m2,
    K: totals.m3,
    X: totals.opening,
    Y: totals.sales,
    Z: totals.closing,
    AB: totals.produced,
  };
  BRIGADE_COLS.forEach((col, i) => (values[col] = totals.byBrigade[i]));
  for (const col of TOTAL_COLS) b.formula(`${col}${r}`, formulaFor(col), tidy(values[col]));
  ctx.report.allocationItems.forEach((_, i) =>
    b.formula(`${ALLOCATION_COLS[i]}${r}`, formulaFor(ALLOCATION_COLS[i]), tidy(totals.allocations[i])),
  );
}
