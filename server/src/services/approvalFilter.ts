// The one place that says which produced packs do not count yet. Kept apart from services/shiftApproval.ts (which needs the
// reports and the insights itself) so those can use it without importing each other in a circle.
import { ShiftApproval } from '../models/ShiftApproval.js';
import { getFeatures } from './features.js';

/**
 * Part of an Entry query that keeps the packs of shifts nobody approved yet out of the totals; empty (matches everything)
 * while the feature is off or nothing waits. Spread it into the `$match` of any aggregate that counts produced packs.
 */
export async function unapprovedProductionFilter(): Promise<Record<string, unknown>> {
  if (!(await getFeatures()).shiftApproval) return {};
  const waiting = await ShiftApproval.find({ status: { $ne: 'approved' } }, { date: 1, shift: 1, brigade: 1 }).lean();
  if (waiting.length === 0) return {};
  return { $nor: waiting.map((w) => ({ kind: 'product_out', date: w.date, shift: w.shift, brigade: w.brigade })) };
}
