// Pure monthly-report calculation. Mirrors the formulas of the original Excel workbook,
// so the web preview, the API and the exported .xlsx always agree.
import {
  BRIGADE_NUMBERS,
  MAX_ALLOCATION_COLUMNS,
  type BrigadeNumber,
  type EntryKind,
  type ProductDto,
  type ProductSection,
  type RawMaterialDto,
  type RawSection,
} from './types.js';
import { daysInMonth } from './time.js';

/** Aggregated quantity: per item, per day (1-based), per brigade (0 = warehouse column С). */
export type Quantities = Map<string, number>;

export function qtyKey(kind: EntryKind, itemId: string, day: number, brigade: number): string {
  return `${kind}|${itemId}|${day}|${brigade}`;
}

export interface ReportInput {
  year: number;
  month: number;
  raws: RawMaterialDto[];
  products: ProductDto[];
  quantities: Quantities;
  rawOpening: Record<string, number>;
  productOpening: Record<string, number>;
}

/** day index 0..days-1 → [С, b1, b2, b3, b4]; null where nothing was entered. */
export type DayCells = (number | null)[][];

export interface RawRow {
  item: RawMaterialDto;
  days: DayCells;
  opening: number; // H
  incoming: number; // I (КИРИМ) — sum of С columns
  byBrigade: number[]; // M..P
  total: number; // L (= F)
  closing: number; // J = H + I − L
  perTon: number | null; // E = F / G
}

export interface RawSubtotal {
  section: RawSection;
  norm: number; // D
  total: number;
  opening: number;
  incoming: number;
  closing: number;
  byBrigade: number[];
  perTon: number | null;
}

export interface ProductRow {
  item: ProductDto;
  days: DayCells;
  opening: number; // X
  sales: number; // Y (СОТУВ)
  byBrigade: number[]; // AC..AF
  produced: number; // AB
  closing: number; // Z = X + AB − Y
  packs: number; // H (= Z, as in the original workbook)
  tons: number; // I = K × F / 1000
  m2: number; // J
  m3: number; // K
  allocations: number[]; // M..U
}

export interface ProductTotals {
  packs: number;
  tons: number;
  m2: number;
  m3: number;
  opening: number;
  sales: number;
  closing: number;
  produced: number;
  byBrigade: number[];
  allocations: number[];
}

export interface MonthReport {
  year: number;
  month: number;
  days: number;
  producedTons: number; // G on the raw sheet = products I (ХАММАСИ)
  rawSections: { section: RawSection; rows: RawRow[]; subtotal: RawSubtotal | null }[];
  productSections: { section: ProductSection; rows: ProductRow[]; subtotal: ProductTotals }[];
  productGrandTotal: ProductTotals;
  allocationItems: RawMaterialDto[];
  brigadeProductionTons: number[];
}

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);
const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);
const safeDiv = (a: number, b: number): number | null => (b === 0 ? null : a / b);

function dayCells(
  quantities: Quantities,
  kinds: { warehouse: EntryKind; brigade: EntryKind },
  itemId: string,
  days: number,
): DayCells {
  const cells: DayCells = [];
  for (let day = 1; day <= days; day += 1) {
    const row: (number | null)[] = [quantities.get(qtyKey(kinds.warehouse, itemId, day, 0)) ?? null];
    for (const b of BRIGADE_NUMBERS) row.push(quantities.get(qtyKey(kinds.brigade, itemId, day, b)) ?? null);
    cells.push(row);
  }
  return cells;
}

function columnSum(cells: DayCells, column: number): number {
  return cells.reduce((acc, row) => acc + (row[column] ?? 0), 0);
}

/**
 * The workbook template only has the main and НК blocks: 2-sort and 3-sort rows are written
 * inside the НК block (site reports keep them apart).
 */
export function foldSortsIntoNk(report: MonthReport): MonthReport {
  if (!report.productSections.some((s) => s.section === 'sort2' || s.section === 'sort3')) return report;
  const nkParts = report.productSections.filter((s) => s.section !== 'main');
  const sumOf = (pick: (t: ProductTotals) => number) => sum(nkParts.map((s) => pick(s.subtotal)));
  const subtotal: ProductTotals = {
    packs: sumOf((t) => t.packs),
    tons: sumOf((t) => t.tons),
    m2: sumOf((t) => t.m2),
    m3: sumOf((t) => t.m3),
    opening: sumOf((t) => t.opening),
    sales: sumOf((t) => t.sales),
    closing: sumOf((t) => t.closing),
    produced: sumOf((t) => t.produced),
    byBrigade: BRIGADE_NUMBERS.map((_, i) => sumOf((t) => t.byBrigade[i] ?? 0)),
    allocations: report.productGrandTotal.allocations.map((_, i) => sumOf((t) => t.allocations[i] ?? 0)),
  };
  return {
    ...report,
    productSections: [
      ...report.productSections.filter((s) => s.section === 'main'),
      { section: 'nk', rows: nkParts.flatMap((s) => s.rows), subtotal },
    ],
  };
}

const RAW_SECTION_ORDER: RawSection[] = ['stone', 'chemical', 'utility'];
const PRODUCT_SECTION_ORDER: ProductSection[] = ['main', 'nk', 'sort2', 'sort3'];

export function sortByOrder<T extends { order: number; name: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function computeMonthReport(input: ReportInput): MonthReport {
  const days = daysInMonth(input.year, input.month);
  // A deactivated item still appears in months where it has quantities or a balance,
  // so history (and locked months) never changes when the catalog is edited later.
  const itemsWithData = new Set([...input.quantities.keys()].map((key) => key.split('|')[1]));
  const hasHistory = (id: string, opening: Record<string, number>): boolean =>
    itemsWithData.has(id) || (opening[id] ?? 0) !== 0;
  const activeProducts = sortByOrder(input.products.filter((p) => p.active || hasHistory(p.id, input.productOpening)));
  const activeRaws = sortByOrder(input.raws.filter((r) => r.active || hasHistory(r.id, input.rawOpening)));
  const allocationItems = activeRaws.filter((r) => r.allocate).slice(0, MAX_ALLOCATION_COLUMNS);

  // --- raw materials (totals do not depend on production) ---
  const rawRowsById = new Map<string, RawRow>();
  for (const item of activeRaws) {
    const cells = dayCells(input.quantities, { warehouse: 'raw_in', brigade: 'raw_use' }, item.id, days);
    const byBrigade = BRIGADE_NUMBERS.map((b) => columnSum(cells, b));
    const total = sum(byBrigade);
    const incoming = item.trackStock ? columnSum(cells, 0) : 0;
    const opening = item.trackStock ? (input.rawOpening[item.id] ?? 0) : 0;
    rawRowsById.set(item.id, {
      item,
      days: cells,
      opening,
      incoming,
      byBrigade,
      total,
      closing: item.trackStock ? opening + incoming - total : 0,
      perTon: null,
    });
  }

  // --- products ---
  const productRows: ProductRow[] = activeProducts.map((item) => {
    const cells = dayCells(input.quantities, { warehouse: 'product_sale', brigade: 'product_out' }, item.id, days);
    const byBrigade = BRIGADE_NUMBERS.map((b) => columnSum(cells, b));
    const produced = sum(byBrigade);
    const sales = columnSum(cells, 0);
    const opening = input.productOpening[item.id] ?? 0;
    const closing = opening + produced - sales;
    const packs = closing;
    const m3 = (item.length * item.width * item.thickness * item.perPack * packs) / 1e9;
    const m2 = ((item.length * item.width) / 1e6) * item.perPack * packs;
    const tons = (m3 * item.density) / 1000;
    return { item, days: cells, opening, sales, byBrigade, produced, closing, packs, tons, m2, m3, allocations: [] };
  });

  const producedTons = sum(productRows.map((r) => r.tons));
  for (const row of productRows) {
    row.allocations = allocationItems.map((raw) => {
      const share = safeDiv(row.tons, producedTons);
      return share === null ? 0 : share * (rawRowsById.get(raw.id)?.total ?? 0);
    });
  }

  for (const row of rawRowsById.values()) row.perTon = safeDiv(row.total, producedTons);

  const rawSections = RAW_SECTION_ORDER.map((section) => {
    const rows = activeRaws.filter((r) => r.section === section).map((r) => rawRowsById.get(r.id)!);
    if (section === 'utility') return { section, rows, subtotal: null };
    const counted = rows.filter((r) => !r.item.excludeFromSubtotal);
    const norm =
      section === 'stone'
        ? (rows[0]?.item.norm ?? 0)
        : sum(counted.map((r) => (r.item.normDisplay === 'number' ? (r.item.norm ?? 0) : 0)));
    const total = sum(counted.map((r) => r.total));
    const subtotal: RawSubtotal = {
      section,
      norm,
      total,
      opening: sum(counted.map((r) => r.opening)),
      incoming: sum(counted.map((r) => r.incoming)),
      closing: sum(counted.map((r) => r.closing)),
      byBrigade: BRIGADE_NUMBERS.map((_, i) => sum(counted.map((r) => r.byBrigade[i]))),
      perTon: safeDiv(total, producedTons),
    };
    return { section, rows, subtotal };
  });

  const totalsOf = (rows: ProductRow[]): ProductTotals => ({
    packs: sum(rows.map((r) => r.packs)),
    tons: sum(rows.map((r) => r.tons)),
    m2: sum(rows.map((r) => r.m2)),
    m3: sum(rows.map((r) => r.m3)),
    opening: sum(rows.map((r) => r.opening)),
    sales: sum(rows.map((r) => r.sales)),
    closing: sum(rows.map((r) => r.closing)),
    produced: sum(rows.map((r) => r.produced)),
    byBrigade: BRIGADE_NUMBERS.map((_, i) => sum(rows.map((r) => r.byBrigade[i]))),
    allocations: allocationItems.map((_, i) => sum(rows.map((r) => r.allocations[i]))),
  });

  const productSections = PRODUCT_SECTION_ORDER.map((section) => {
    const rows = productRows.filter((r) => r.item.section === section);
    return { section, rows, subtotal: totalsOf(rows) };
  });

  // Tons produced by each brigade (packs → m3 → tons), for dashboards.
  const brigadeProductionTons = BRIGADE_NUMBERS.map((_, i) =>
    sum(
      productRows.map((r) => {
        const packs = r.byBrigade[i];
        const m3 = (r.item.length * r.item.width * r.item.thickness * r.item.perPack * packs) / 1e9;
        return (m3 * r.item.density) / 1000;
      }),
    ),
  );

  return {
    year: input.year,
    month: input.month,
    days,
    producedTons,
    rawSections,
    productSections,
    productGrandTotal: totalsOf(productRows),
    allocationItems,
    brigadeProductionTons,
  };
}

export function closingBalances(report: MonthReport): { raw: Record<string, number>; product: Record<string, number> } {
  const raw: Record<string, number> = {};
  for (const section of report.rawSections) {
    for (const row of section.rows) if (row.item.trackStock) raw[row.item.id] = row.closing;
  }
  const product: Record<string, number> = {};
  for (const section of report.productSections) {
    for (const row of section.rows) product[row.item.id] = row.closing;
  }
  return { raw, product };
}

export type { BrigadeNumber };
export { zeros };
