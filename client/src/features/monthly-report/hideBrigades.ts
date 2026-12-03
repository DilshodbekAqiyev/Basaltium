import type { DayCells, MonthReportDto } from '@/lib/types';

/** Day cells are [warehouse, brigade 1..4]: keep the warehouse and the brigades marked visible. */
function dayCells(days: DayCells, visible: readonly boolean[]): DayCells {
  return days.map((cells) => cells.filter((_, i) => i === 0 || visible[i - 1]));
}

function pick<T>(values: readonly T[], visible: readonly boolean[]): T[] {
  return values.filter((_, i) => visible[i]);
}

/**
 * Drops the columns of core brigades the superadmin hid from the in-app report. Display only: every
 * total keeps counting them, exactly like the Excel export.
 */
export function hideCoreBrigades(report: MonthReportDto, visible: readonly boolean[]): MonthReportDto {
  if (visible.every(Boolean)) return report;
  return {
    ...report,
    rawSections: report.rawSections.map((s) => ({
      ...s,
      rows: s.rows.map((r) => ({ ...r, byBrigade: pick(r.byBrigade, visible), days: dayCells(r.days, visible) })),
      subtotal: s.subtotal && { ...s.subtotal, byBrigade: pick(s.subtotal.byBrigade, visible) },
    })),
    productSections: report.productSections.map((s) => ({
      ...s,
      rows: s.rows.map((r) => ({ ...r, byBrigade: pick(r.byBrigade, visible), days: dayCells(r.days, visible) })),
      subtotal: { ...s.subtotal, byBrigade: pick(s.subtotal.byBrigade, visible) },
    })),
    productGrandTotal: { ...report.productGrandTotal, byBrigade: pick(report.productGrandTotal.byBrigade, visible) },
  };
}

/** Day columns of a report grid: the warehouse and every brigade, or only the chosen brigade's own column. */
export function dayColumns(
  warehouseCode: string,
  brigadeCodes: readonly string[],
  brigade: number | null,
): { dayCodes: string[]; dayIndexes?: number[] } {
  const own = brigade === null ? undefined : brigadeCodes[brigade - 1];
  if (own === undefined) return { dayCodes: [warehouseCode, ...brigadeCodes] };
  return { dayCodes: [own], dayIndexes: [brigade as number] };
}
