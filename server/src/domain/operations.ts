// Plant records beside the shift report: the production plan, downtime, scrap and customer payments (no database here).
export const DOWNTIME_REASONS = ['equipment', 'power', 'raw', 'repair', 'other'] as const;
export type DowntimeReason = (typeof DOWNTIME_REASONS)[number];

export const SCRAP_REASONS = ['crack', 'size', 'chip', 'moisture', 'other'] as const;
export type ScrapReason = (typeof SCRAP_REASONS)[number];

/** A shift lasts 12 hours, so a downtime longer than that is a typing mistake. */
export const MAX_DOWNTIME_MINUTES = 720;

export interface PlanProgress {
  /** Target tons; null while no plan is set for the month. */
  planTons: number | null;
  actualTons: number;
  /** Percent of the plan made so far; null without a plan. */
  percent: number | null;
  /** The month's tons if the pace so far holds; null without production. */
  forecastTons: number | null;
  daysElapsed: number;
  daysInMonth: number;
}

/** Progress against the plan: `daysElapsed` is the days of the month that have passed (the whole month once it is over). */
export function planProgress(planTons: number | null, actualTons: number, daysElapsed: number, daysInMonth: number): PlanProgress {
  const elapsed = Math.min(Math.max(daysElapsed, 0), daysInMonth);
  return {
    planTons,
    actualTons,
    percent: planTons !== null && planTons > 0 ? (actualTons / planTons) * 100 : null,
    forecastTons: elapsed > 0 && actualTons > 0 ? (actualTons / elapsed) * daysInMonth : null,
    daysElapsed: elapsed,
    daysInMonth,
  };
}

/** What a customer owes: everything sold to them less everything they paid; negative means they paid ahead. */
export function customerDebt(sold: number, paid: number): number {
  return Math.round(sold - paid);
}
