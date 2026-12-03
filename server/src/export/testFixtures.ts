// Deterministic in-memory catalog + quantities used by exporter/report tests and the sample script.
import { DEFAULT_PRODUCTS, DEFAULT_RAWS, DEFAULT_SETTINGS } from '../domain/defaults.js';
import { qtyKey, type Quantities, type ReportInput } from '../domain/report.js';
import type { ProductDto, RawMaterialDto } from '../domain/types.js';

export function fixtureRaws(): RawMaterialDto[] {
  return DEFAULT_RAWS.map((seed, index) => ({
    id: `raw${index + 1}`,
    name: seed.name,
    unit: seed.unit,
    section: seed.section,
    dailySection: seed.dailySection ?? null,
    order: index + 1,
    norm: seed.norm,
    normDisplay: seed.normDisplay ?? 'number',
    perTonDisplay: seed.perTonDisplay ?? 'number',
    trackStock: seed.trackStock ?? true,
    excludeFromSubtotal: seed.excludeFromSubtotal ?? false,
    allocate: seed.allocate ?? false,
    hiddenInExport: seed.hiddenInExport ?? false,
    active: true,
  }));
}

export function fixtureProducts(): ProductDto[] {
  return DEFAULT_PRODUCTS.map((seed, index) => ({ id: `prod${index + 1}`, ...seed, order: index + 1, active: true, testOnly: false }));
}

/** Every brigade works every other day; quantities are small integers derived from indexes. */
export function fixtureInput(year = 2026, month = 11): ReportInput {
  const raws = fixtureRaws();
  const products = fixtureProducts();
  const quantities: Quantities = new Map();
  for (let day = 1; day <= 30; day += 1) {
    for (let b = 1; b <= 4; b += 1) {
      if ((day + b) % 2 !== 0) continue;
      products.forEach((p, i) => quantities.set(qtyKey('product_out', p.id, day, b), ((day + i + b) % 5) + 1));
      raws.forEach((r, i) => quantities.set(qtyKey('raw_use', r.id, day, b), (day * 10 + i * 3 + b) % 97));
    }
    if (day % 3 === 0) {
      raws.forEach((r, i) => r.trackStock && quantities.set(qtyKey('raw_in', r.id, day, 0), 500 + i));
      products.forEach((p, i) => quantities.set(qtyKey('product_sale', p.id, day, 0), i + 2));
    }
  }
  return {
    year,
    month,
    raws,
    products,
    quantities,
    rawOpening: { raw1: 12000, raw5: 300 },
    productOpening: { prod1: 40, prod3: 25 },
  };
}

export const fixtureSettings = DEFAULT_SETTINGS;
