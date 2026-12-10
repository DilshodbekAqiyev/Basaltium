import { memo, useMemo } from 'react';
import { t } from '@/i18n/store';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { MonthReportDto, ProductRow, ProductTotals } from '@/lib/types';
import { ReportGrid, type GridColumn, type GridRow, type GridValue } from './ReportGrid';
import { dayColumns } from './hideBrigades';

type Props = {
  report: MonthReportDto;
  warehouseCode: string;
  brigadeCodes: string[];
  /** 1-based brigade whose products only are listed; null lists every product. */
  brigade: number | null;
};

function shortName(name: string): string {
  return name.length > 14 ? `${name.slice(0, 13)}…` : name;
}

function totalsCells(t: ProductTotals): GridValue[] {
  return [t.packs, t.tons, t.m2, t.m3, ...t.allocations, t.opening, t.produced, t.sales, t.closing, ...t.byBrigade];
}

/** The numeric cells of one grade, in column order. */
function rowCells(row: ProductRow): GridValue[] {
  return [row.packs, row.tons, row.m2, row.m3, ...row.allocations, row.opening, row.produced, row.sales, row.closing, ...row.byBrigade];
}

/**
 * What one brigade made of a grade, in column order: its packs with their m², m³ and tons, the raw
 * materials in proportion to its share of the month's production, and its own brigade column. Stock
 * columns belong to the warehouse, not to a brigade, so they stay blank.
 */
function brigadeCells(row: ProductRow, index: number): GridValue[] {
  const packs = row.byBrigade[index] ?? 0;
  const { length, width, thickness, density, perPack } = row.item;
  const m3 = (length * width * thickness * perPack * packs) / 1e9;
  const m2 = (length * width * perPack * packs) / 1e6;
  const share = row.produced > 0 ? packs / row.produced : 0;
  return [packs, (m3 * density) / 1000, m2, m3, ...row.allocations.map((a) => a * share), '', packs, '', '', packs];
}

function itemRow(row: ProductRow, cells: GridValue[]): GridRow {
  const { item } = row;
  return {
    key: item.id,
    variant: 'item',
    label: item.name,
    sublabel: t('prod.spec', { length: item.length, width: item.width, thickness: item.thickness, perPack: item.perPack }),
    days: row.days,
    cells,
  };
}

/** A grade with no balance, production or sales this month is left out instead of shown as a row of zeros. */
const hasActivity = (row: ProductRow): boolean =>
  [row.opening, row.produced, row.sales, row.closing, row.packs, ...row.byBrigade].some((v) => v !== 0);

const byMarka = (a: ProductRow, b: ProductRow): number =>
  a.item.density - b.item.density || a.item.thickness - b.item.thickness || a.item.length - b.item.length || a.item.width - b.item.width;

/** Grades produced this month first, then those that only carry stock; marka ascending inside each group. */
function visibleRows(rows: ProductRow[]): ProductRow[] {
  const active = rows.filter(hasActivity);
  return [...active.filter((r) => r.produced !== 0).sort(byMarka), ...active.filter((r) => r.produced === 0).sort(byMarka)];
}

function buildColumns(report: MonthReportDto, brigadeCodes: string[], brigade: number | null): GridColumn[] {
  const own = brigade === null ? undefined : brigadeCodes[brigade - 1];
  const codes = own === undefined ? brigadeCodes : [own];
  const first = own === undefined ? 1 : (brigade as number);
  return [
    { key: 'packs', header: t('prod.packs'), title: t(own === undefined ? 'prod.stockTitle' : 'prod.madeTitle'), decimals: 0, emphasis: true },
    { key: 'tons', header: t('unit.tn'), title: t('prod.weightTitle'), decimals: 3, emphasis: true },
    { key: 'm2', header: t('unit.m2'), decimals: 2 },
    { key: 'm3', header: t('unit.m3'), decimals: 3 },
    ...report.allocationItems.map((raw) => ({
      key: `alloc-${raw.id}`,
      header: shortName(raw.name),
      title: t('prod.allocTitle', { name: raw.name, unit: raw.unit }),
      decimals: 2,
    })),
    { key: 'opening', header: t('raw.opening'), decimals: 0 },
    { key: 'produced', header: t('prod.produced'), title: t('prod.producedTitle'), decimals: 0, emphasis: true },
    { key: 'sales', header: t('prod.sales'), title: t('prod.salesTitle'), decimals: 0 },
    { key: 'closing', header: t('raw.closing'), decimals: 0 },
    ...codes.map((code, i) => ({ key: `b${first + i}`, header: code, title: t('prod.brigadeTitle', { number: first + i }), decimals: 0 })),
  ];
}

/** Column-wise sum of the listed rows' cells; a column with nothing to add stays blank. */
function sumCells(rows: GridValue[][]): GridValue[] {
  const width = rows[0]?.length ?? 0;
  return Array.from({ length: width }, (_, i) => {
    const values = rows.map((r) => r[i]).filter((v): v is number => typeof v === 'number');
    return values.length === 0 ? '' : values.reduce((acc, v) => acc + v, 0);
  });
}

/** The products this brigade produced this month, marka ascending. */
const producedBy = (rows: ProductRow[], index: number): ProductRow[] =>
  rows.filter((r) => (r.byBrigade[index] ?? 0) !== 0).sort(byMarka);

function buildRows(report: MonthReportDto, index: number | null): GridRow[] {
  const rows: GridRow[] = [];
  const allCells: GridValue[][] = [];
  for (const section of report.productSections) {
    const shown = index === null ? visibleRows(section.rows) : producedBy(section.rows, index);
    if (shown.length === 0) continue;
    const cells = shown.map((r) => (index === null ? rowCells(r) : brigadeCells(r, index)));
    rows.push({ key: `sec-${section.section}`, variant: 'section', label: PRODUCT_SECTION_LABELS[section.section], cells: [], days: null });
    allCells.push(...cells);
    rows.push(...shown.map((r, i) => itemRow(r, cells[i] ?? [])));
    rows.push({
      key: `sub-${section.section}`,
      variant: 'subtotal',
      label: t('report.subtotal', { name: PRODUCT_SECTION_LABELS[section.section].toLowerCase() }),
      cells: index === null ? totalsCells(section.subtotal) : sumCells(cells),
      days: null,
    });
  }
  rows.push({
    key: 'grand',
    variant: 'total',
    label: t('prod.grand'),
    cells: index === null ? totalsCells(report.productGrandTotal) : sumCells(allCells),
    days: null,
  });
  return rows;
}

function ProductReportImpl({ report, warehouseCode, brigadeCodes, brigade }: Props) {
  // A brigade that is hidden from the report has no column to filter by, so its view falls back to everything.
  const ownBrigade = brigade !== null && brigadeCodes[brigade - 1] !== undefined ? brigade : null;
  const columns = useMemo(() => buildColumns(report, brigadeCodes, ownBrigade), [report, brigadeCodes, ownBrigade]);
  const rows = useMemo(() => buildRows(report, ownBrigade === null ? null : ownBrigade - 1), [report, ownBrigade]);
  const { dayCodes, dayIndexes } = useMemo(() => dayColumns(warehouseCode, brigadeCodes, ownBrigade), [warehouseCode, brigadeCodes, ownBrigade]);

  return (
    <ReportGrid
      caption={t('report.productCaption')}
      year={report.year}
      month={report.month}
      days={report.days}
      columns={columns}
      dayCodes={dayCodes}
      dayIndexes={dayIndexes}
      rows={rows}
      dayDecimals={0}
    />
  );
}

export const ProductReport = memo(ProductReportImpl);
