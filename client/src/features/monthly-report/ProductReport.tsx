import { memo, useMemo } from 'react';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { MonthReportDto, ProductRow, ProductTotals } from '@/lib/types';
import { ReportGrid, type GridColumn, type GridRow } from './ReportGrid';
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

function totalsCells(t: ProductTotals): number[] {
  return [t.packs, t.tons, t.m2, t.m3, ...t.allocations, t.opening, t.produced, t.sales, t.closing, ...t.byBrigade];
}

/** The numeric cells of one grade, in column order. */
function rowCells(row: ProductRow): number[] {
  return [row.packs, row.tons, row.m2, row.m3, ...row.allocations, row.opening, row.produced, row.sales, row.closing, ...row.byBrigade];
}

function itemRow(row: ProductRow): GridRow {
  const { item } = row;
  return {
    key: item.id,
    variant: 'item',
    label: item.name,
    sublabel: `${item.length}×${item.width}×${item.thickness} · ${item.perPack} dona`,
    days: row.days,
    cells: rowCells(row),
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

function buildColumns(report: MonthReportDto, brigadeCodes: string[]): GridColumn[] {
  return [
    { key: 'packs', header: 'Pachka', title: 'Qoldiq, pachka', decimals: 0, emphasis: true },
    { key: 'tons', header: 'tn', title: "Og'irlik, tn", decimals: 3, emphasis: true },
    { key: 'm2', header: 'm²', decimals: 2 },
    { key: 'm3', header: 'm³', decimals: 3 },
    ...report.allocationItems.map((raw) => ({
      key: `alloc-${raw.id}`,
      header: shortName(raw.name),
      title: `${raw.name} — mahsulotga taqsimlangan sarf (${raw.unit})`,
      decimals: 2,
    })),
    { key: 'opening', header: 'Oy boshi', decimals: 0 },
    { key: 'produced', header: 'Ishlab chiqarildi', title: 'Oy davomida ishlab chiqarilgan', decimals: 0, emphasis: true },
    { key: 'sales', header: 'Sotuv', title: 'Sotuv (СОТУВ)', decimals: 0 },
    { key: 'closing', header: 'Oy oxiri', decimals: 0 },
    ...brigadeCodes.map((code, i) => ({ key: `b${i + 1}`, header: code, title: `${i + 1}-brigada ishlab chiqargan`, decimals: 0 })),
  ];
}

/** Column-wise sum of grades, for the subtotals of a brigade's own list. */
function sumCells(rows: ProductRow[]): number[] {
  const width = rows[0] ? rowCells(rows[0]).length : 0;
  return Array.from({ length: width }, (_, i) => rows.reduce((acc, r) => acc + (rowCells(r)[i] ?? 0), 0));
}

/** The products this brigade produced this month, marka ascending. */
const producedBy = (rows: ProductRow[], brigade: number): ProductRow[] =>
  rows.filter((r) => (r.byBrigade[brigade - 1] ?? 0) !== 0).sort(byMarka);

function buildRows(report: MonthReportDto, brigade: number | null): GridRow[] {
  const rows: GridRow[] = [];
  const allShown: ProductRow[] = [];
  for (const section of report.productSections) {
    const shown = brigade === null ? visibleRows(section.rows) : producedBy(section.rows, brigade);
    if (shown.length === 0) continue;
    rows.push({ key: `sec-${section.section}`, variant: 'section', label: PRODUCT_SECTION_LABELS[section.section], cells: [], days: null });
    allShown.push(...shown);
    rows.push(...shown.map(itemRow));
    rows.push({
      key: `sub-${section.section}`,
      variant: 'subtotal',
      label: `Jami: ${PRODUCT_SECTION_LABELS[section.section].toLowerCase()}`,
      cells: brigade === null ? totalsCells(section.subtotal) : sumCells(shown),
      days: null,
    });
  }
  rows.push({
    key: 'grand',
    variant: 'total',
    label: 'UMUMIY JAMI',
    cells: brigade === null ? totalsCells(report.productGrandTotal) : sumCells(allShown),
    days: null,
  });
  return rows;
}

function ProductReportImpl({ report, warehouseCode, brigadeCodes, brigade }: Props) {
  const columns = useMemo(() => buildColumns(report, brigadeCodes), [report, brigadeCodes]);
  const rows = useMemo(() => buildRows(report, brigade), [report, brigade]);
  const { dayCodes, dayIndexes } = useMemo(() => dayColumns(warehouseCode, brigadeCodes, brigade), [warehouseCode, brigadeCodes, brigade]);

  return (
    <ReportGrid
      caption="Tayyor mahsulot oylik hisoboti"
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
