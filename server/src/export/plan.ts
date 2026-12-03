// Decides, before anything is written, which output row each item/subtotal/footer occupies and which
// template row it is styled from. Both sheets reference each other's rows in formulas, so the
// two plans are computed first and the writers then only fill values.
import type { MonthReport, ProductRow, RawRow } from '../domain/report.js';
import { PRODUCT_TEMPLATE, RAW_TEMPLATE, pickSlot } from './layout.js';

export interface PlannedRow<T> {
  out: number;
  tpl: number;
  item: T;
}

export interface RawPlan {
  header: { tpl: number; out: number }[];
  sections: {
    section: 'stone' | 'chemical' | 'utility';
    rows: PlannedRow<RawRow>[];
    subtotal: { tpl: number; out: number } | null;
  }[];
  trailing: { tpl: number; out: number }[];
  rowOf: Map<string, number>;
  signatureRows: number[];
  printAreaLastRow: number;
}

export interface ProductPlan {
  header: { tpl: number; out: number }[];
  sections: {
    section: 'main' | 'nk';
    rows: PlannedRow<ProductRow>[];
    subtotal: { tpl: number; out: number };
  }[];
  spacer: { tpl: number; out: number };
  grandTotal: { tpl: number; out: number };
  trailing: { tpl: number; out: number }[];
  signatureRows: number[];
  printAreaLastRow: number;
}

function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
}

export function planRawSheet(report: MonthReport): RawPlan {
  const header = RAW_TEMPLATE.headerRows.map((r) => ({ tpl: r, out: r }));
  let next = header.length + 1;
  const rowOf = new Map<string, number>();
  const sections = report.rawSections.map(({ section, rows }) => {
    const slots = RAW_TEMPLATE.sections[section];
    const planned = rows.map((row, index) => {
      const out = next;
      next += 1;
      rowOf.set(row.item.id, out);
      return { out, tpl: pickSlot(slots.slots, index, rows.length), item: row };
    });
    let subtotal: { tpl: number; out: number } | null = null;
    if (slots.subtotal !== null) {
      subtotal = { tpl: slots.subtotal, out: next };
      next += 1;
    }
    return { section, rows: planned, subtotal };
  });
  const offset = next - RAW_TEMPLATE.trailingFrom;
  const trailing = range(RAW_TEMPLATE.trailingFrom, RAW_TEMPLATE.trailingTo).map((tpl) => ({ tpl, out: tpl + offset }));
  return {
    header,
    sections,
    trailing,
    rowOf,
    signatureRows: RAW_TEMPLATE.signatureRows.map((r) => r + offset),
    printAreaLastRow: RAW_TEMPLATE.printAreaLastRow + offset,
  };
}

const hasActivity = (row: ProductRow): boolean =>
  [row.opening, row.produced, row.sales, row.closing, row.packs, ...row.byBrigade].some((v) => v !== 0);

export function planProductSheet(report: MonthReport): ProductPlan {
  const header = PRODUCT_TEMPLATE.headerRows.map((r) => ({ tpl: r, out: r }));
  let next = header.length + 1;
  const sections = report.productSections.map(({ section: reportSection, rows }) => {
    // The template has main and НК blocks only; sorts 2 and 3 were folded into НК before planning.
    const section: 'main' | 'nk' = reportSection === 'main' ? 'main' : 'nk';
    const slots = PRODUCT_TEMPLATE.sections[section];
    // A grade with no stock, production or sales this month is left out instead of written as a row of zeros.
    const listed = rows.filter(hasActivity);
    const planned = listed.map((row, index) => {
      const out = next;
      next += 1;
      return { out, tpl: pickSlot(slots.slots, index, listed.length), item: row };
    });
    const subtotal = { tpl: slots.subtotal, out: next };
    next += 1;
    return { section, rows: planned, subtotal };
  });
  const spacer = { tpl: PRODUCT_TEMPLATE.spacerRow, out: next };
  next += 1;
  const grandTotal = { tpl: PRODUCT_TEMPLATE.grandTotalRow, out: next };
  next += 1;
  const offset = next - PRODUCT_TEMPLATE.trailingFrom;
  const trailing = range(PRODUCT_TEMPLATE.trailingFrom, PRODUCT_TEMPLATE.trailingTo).map((tpl) => ({
    tpl,
    out: tpl + offset,
  }));
  return {
    header,
    sections,
    spacer,
    grandTotal,
    trailing,
    signatureRows: PRODUCT_TEMPLATE.signatureRows.map((r) => r + offset),
    printAreaLastRow: PRODUCT_TEMPLATE.printAreaLastRow + offset,
  };
}

/** Template-row → output-row translation for rows that exist once (header, subtotals, footer). */
export function fixedRowMap(entries: { tpl: number; out: number }[]): Map<number, number> {
  return new Map(entries.map((e) => [e.tpl, e.out]));
}
