// Fills the "xomashyo" (raw materials) sheet.
import type { MonthReport, RawRow, RawSubtotal } from '../domain/report.js';
import type { SettingsDto } from '../domain/types.js';
import { MONTHS_CYRILLIC_UPPER } from '../domain/defaults.js';
import { RAW_FIRST_DAY_COL, RAW_TEMPLATE, blockSumFormula, columnLetter, dayColumn, estimateNameHeight, sumRowsFormula } from './layout.js';
import { fixedRowMap, type RawPlan } from './plan.js';
import { applyMerges, templateMerges } from './merges.js';
import { tidy, type SheetBuilder } from './sheetCopy.js';

export interface RawSheetContext {
  report: MonthReport;
  settings: SettingsDto;
  plan: RawPlan;
  productSheetName: string;
  productGrandRow: number;
}

const BRIGADE_COLS = ['M', 'N', 'O', 'P'];

export function writeRawSheet(b: SheetBuilder, ctx: RawSheetContext): void {
  const { plan } = ctx;
  b.copyFrame(`A1:F${plan.printAreaLastRow}`);

  for (const h of plan.header) b.copyRow(h.tpl, h.out, 'constants');
  for (const section of plan.sections) {
    for (const row of section.rows) b.copyRow(row.tpl, row.out, 'none');
    if (section.subtotal) b.copyRow(section.subtotal.tpl, section.subtotal.out, 'strings');
  }
  for (const t of plan.trailing) b.copyRow(t.tpl, t.out, t.tpl <= RAW_TEMPLATE.lastValueRow ? 'strings' : 'none');

  const fixed = fixedRowMap([
    ...plan.header,
    ...plan.trailing,
    ...plan.sections.flatMap((s) => (s.subtotal ? [s.subtotal] : [])),
  ]);
  const stone = plan.sections.find((s) => s.section === 'stone');
  applyMerges(b.out, templateMerges(b.tpl), fixed, (top, bottom) => {
    const slots = RAW_TEMPLATE.sections.stone.slots;
    if (!stone || stone.rows.length < 2 || top !== slots[0] || bottom !== slots[slots.length - 1]) return null;
    return { top: stone.rows[0].out, bottom: stone.rows[stone.rows.length - 1].out };
  });

  writeHeader(b, ctx);
  let number = 1;
  for (const section of plan.sections) {
    section.rows.forEach((planned, index) => {
      writeItemRow(b, ctx, planned.out, planned.tpl, planned.item, number, section.section === 'stone' && index > 0);
      number += 1;
    });
    const report = ctx.report.rawSections.find((s) => s.section === section.section);
    if (section.subtotal && report?.subtotal) {
      const counted = section.rows.filter((r) => !r.item.item.excludeFromSubtotal).map((r) => r.out);
      const normRows = section.section === 'stone' ? section.rows.map((r) => r.out) : counted;
      writeSubtotal(b, ctx, section.subtotal.out, report.subtotal, counted, normRows);
    }
  }
  ctx.settings.texts.rawSignatures.forEach((text, i) => {
    const row = plan.signatureRows[i];
    if (row !== undefined) b.set(`B${row}`, text);
  });
}

function writeHeader(b: SheetBuilder, { report, settings }: RawSheetContext): void {
  const month = MONTHS_CYRILLIC_UPPER[report.month - 1];
  const { texts, warehouse, brigades } = settings;
  b.set('A1', `${report.year}-йил ${month} ойида ишлаб чиқариш учун сарфланган хом ашё миқдори ${texts.lineName}`);
  b.set('E1', texts.rawApprovalDateLine.replace('{year}', String(report.year)));
  b.set('E2', texts.rawApproveWord);
  b.set('E3', texts.rawApproverLine);
  b.set('L4', `${month} ОЙИ`);
  b.set('H5', warehouse.rawHeader);
  brigades.forEach((brigade, i) => b.set(`${BRIGADE_COLS[i]}5`, `жами ${brigade.code}`));
  for (let day = 31; day >= 1; day -= 1) {
    const col = dayColumn(RAW_FIRST_DAY_COL, day, 0);
    b.set(`${columnLetter(col)}4`, day <= report.days ? new Date(Date.UTC(report.year, report.month - 1, day)) : null);
    b.set(`${columnLetter(col)}5`, warehouse.rawCode);
    brigades.forEach((brigade, i) => b.set(`${columnLetter(col + i + 1)}5`, brigade.code));
  }
}

function writeItemRow(
  b: SheetBuilder,
  ctx: RawSheetContext,
  r: number,
  tplRow: number,
  row: RawRow,
  number: number,
  normMergedAway: boolean,
): void {
  const { item } = row;
  const produced = ctx.report.producedTons;
  b.out.getRow(r).hidden = item.hiddenInExport;
  const tplName = b.tpl.getCell(`B${tplRow}`).value;
  if (String(tplName ?? '').trim() !== item.name.trim()) {
    b.out.getRow(r).height = estimateNameHeight(item.name, b.tpl.getRow(tplRow).height);
  }

  b.set(`A${r}`, number);
  b.set(`B${r}`, item.name);
  b.set(`C${r}`, item.unit);
  if (!normMergedAway) {
    if (item.normDisplay === 'number') b.number(`D${r}`, item.norm);
    else if (item.normDisplay === 'dash') b.set(`D${r}`, '-');
  }
  if (item.perTonDisplay === 'number') b.formula(`E${r}`, `IFERROR(F${r}/G${r},0)`, tidy(row.perTon ?? 0));
  else if (item.perTonDisplay === 'dash') b.set(`E${r}`, '-');
  b.formula(`F${r}`, `+L${r}`, tidy(row.total));
  b.formula(`G${r}`, `'${ctx.productSheetName}'!$I$${ctx.productGrandRow}`, tidy(produced));
  if (item.trackStock) {
    b.number(`H${r}`, row.opening === 0 ? null : tidy(row.opening));
    b.formula(`I${r}`, blockSumFormula(RAW_FIRST_DAY_COL, 0, r), tidy(row.incoming));
    b.formula(`J${r}`, `+H${r}+I${r}-L${r}`, tidy(row.closing));
  }
  b.formula(`L${r}`, `SUM(M${r}:P${r})`, tidy(row.total));
  BRIGADE_COLS.forEach((col, i) => b.formula(`${col}${r}`, blockSumFormula(RAW_FIRST_DAY_COL, i + 1, r), tidy(row.byBrigade[i])));

  row.days.forEach((cells, dayIndex) => {
    cells.forEach((value, sub) => {
      b.number(`${columnLetter(dayColumn(RAW_FIRST_DAY_COL, dayIndex + 1, sub))}${r}`, value);
    });
  });
}

function writeSubtotal(
  b: SheetBuilder,
  ctx: RawSheetContext,
  r: number,
  subtotal: RawSubtotal,
  rows: number[],
  normRows: number[],
): void {
  b.formula(`D${r}`, sumRowsFormula('D', normRows), tidy(subtotal.norm));
  b.formula(`E${r}`, `IFERROR(F${r}/G${r},0)`, tidy(subtotal.perTon ?? 0));
  b.formula(`F${r}`, sumRowsFormula('F', rows), tidy(subtotal.total));
  b.formula(`G${r}`, `'${ctx.productSheetName}'!$I$${ctx.productGrandRow}`, tidy(ctx.report.producedTons));
  b.formula(`H${r}`, sumRowsFormula('H', rows), tidy(subtotal.opening));
  b.formula(`I${r}`, sumRowsFormula('I', rows), tidy(subtotal.incoming));
  b.formula(`J${r}`, sumRowsFormula('J', rows), tidy(subtotal.closing));
  b.formula(`L${r}`, sumRowsFormula('L', rows), tidy(subtotal.total));
  BRIGADE_COLS.forEach((col, i) => b.formula(`${col}${r}`, sumRowsFormula(col, rows), tidy(subtotal.byBrigade[i])));
}
