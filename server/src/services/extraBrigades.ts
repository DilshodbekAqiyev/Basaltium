// Figures of added brigades the superadmin chose to show (showInReports), for the in-app monthly
// report and dashboard only. Kept apart from MonthReport on purpose: the Excel exporter, core totals,
// warehouse stock and carried openings never see these entries (see services/reports.ts).
import { Entry } from '../models/Entry.js';
import { daysInMonth } from '../domain/time.js';
import type { BrigadeSettings, ProductDto, RawMaterialDto, SettingsDto } from '../domain/types.js';
import { listProducts, listRaws } from './catalog.js';
import { visibleExtraBrigades, type ExtraSection } from './settings.js';

/** day index 0..days-1 → one value per visible extra brigade (same order as `brigades`). */
type ExtraDayCells = (number | null)[][];

export interface ExtraRawRow {
  item: RawMaterialDto;
  days: ExtraDayCells;
  byBrigade: number[];
  total: number;
}

export interface ExtraProductRow {
  item: ProductDto;
  days: ExtraDayCells;
  byBrigade: number[];
  produced: number;
  tons: number;
  m2: number;
  m3: number;
}

export interface ExtraProductTotals {
  byBrigade: number[];
  produced: number;
  tons: number;
  m2: number;
  m3: number;
}

export interface ExtraBrigadesReport {
  brigades: Pick<BrigadeSettings, 'number' | 'name' | 'code'>[];
  /** Only items with extra-brigade quantities this month; test-only grades included. */
  raws: ExtraRawRow[];
  products: ExtraProductRow[];
  productTotals: ExtraProductTotals;
  /** Tons produced per visible extra brigade (same order as `brigades`). */
  brigadeProductionTons: number[];
}

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

function productM3(p: ProductDto, packs: number): number {
  return (p.length * p.width * p.thickness * p.perPack * packs) / 1e9;
}

function productFigures(p: ProductDto, packs: number): { tons: number; m2: number; m3: number } {
  const m3 = productM3(p, packs);
  return { m3, tons: (m3 * p.density) / 1000, m2: (p.length * p.width * p.perPack * packs) / 1e6 };
}

/** Per item: a days × brigades grid of summed quantities (day and night shifts add up). */
function grids(
  entries: { date: string; item: unknown; brigade?: number | null; qty: number }[],
  brigadeIndex: Map<number, number>,
  days: number,
): Map<string, ExtraDayCells> {
  const byItem = new Map<string, ExtraDayCells>();
  for (const e of entries) {
    const column = brigadeIndex.get(e.brigade ?? 0);
    if (column === undefined) continue;
    const id = String(e.item);
    const grid = byItem.get(id) ?? Array.from({ length: days }, () => Array.from({ length: brigadeIndex.size }, () => null as number | null));
    const day = Number(e.date.slice(8, 10)) - 1;
    grid[day][column] = (grid[day][column] ?? 0) + e.qty;
    byItem.set(id, grid);
  }
  return byItem;
}

const columnTotals = (grid: ExtraDayCells, width: number): number[] =>
  Array.from({ length: width }, (_, j) => sum(grid.map((row) => row[j] ?? 0)));

export function emptyExtraReport(): ExtraBrigadesReport {
  return { brigades: [], raws: [], products: [], productTotals: { byBrigade: [], produced: 0, tons: 0, m2: 0, m3: 0 }, brigadeProductionTons: [] };
}

export async function loadExtraBrigades(year: number, month: number, settings: SettingsDto, section: ExtraSection): Promise<ExtraBrigadesReport> {
  const visible = visibleExtraBrigades(settings, section);
  if (visible.length === 0) return emptyExtraReport();
  const brigadeIndex = new Map(visible.map((b, i) => [b.number, i]));
  const days = daysInMonth(year, month);
  const [entries, raws, products] = await Promise.all([
    Entry.find({ year, month, kind: { $in: ['raw_use', 'product_out'] }, brigade: { $in: visible.map((b) => b.number) } }).lean(),
    listRaws(),
    listProducts(),
  ]);
  const rawGrids = grids(entries.filter((e) => e.kind === 'raw_use'), brigadeIndex, days);
  const productGrids = grids(entries.filter((e) => e.kind === 'product_out'), brigadeIndex, days);

  // Catalog order keeps extra rows aligned with the core report's rows.
  const rawRows: ExtraRawRow[] = raws
    .filter((r) => rawGrids.has(r.id))
    .map((item) => {
      const grid = rawGrids.get(item.id)!;
      const byBrigade = columnTotals(grid, visible.length);
      return { item, days: grid, byBrigade, total: sum(byBrigade) };
    });
  const productRows: ExtraProductRow[] = products
    .filter((p) => productGrids.has(p.id))
    .map((item) => {
      const grid = productGrids.get(item.id)!;
      const byBrigade = columnTotals(grid, visible.length);
      const produced = sum(byBrigade);
      return { item, days: grid, byBrigade, produced, ...productFigures(item, produced) };
    });

  return {
    brigades: visible.map(({ number, name, code }) => ({ number, name, code })),
    raws: rawRows,
    products: productRows,
    productTotals: {
      byBrigade: visible.map((_, j) => sum(productRows.map((r) => r.byBrigade[j]))),
      produced: sum(productRows.map((r) => r.produced)),
      tons: sum(productRows.map((r) => r.tons)),
      m2: sum(productRows.map((r) => r.m2)),
      m3: sum(productRows.map((r) => r.m3)),
    },
    brigadeProductionTons: visible.map((_, j) => sum(productRows.map((r) => productFigures(r.item, r.byBrigade[j]).tons))),
  };
}
