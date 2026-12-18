// The production plan against what the plant has made: a month's target in tons, the tons so far, the percentage and the forecast.
import { config } from '../config.js';
import { planProgress, type PlanProgress } from '../domain/operations.js';
import { daysInMonth, localClock, parseIsoDate } from '../domain/time.js';
import { ProductionPlan } from '../models/Operations.js';
import { ReportLoader } from './reports.js';

/** How many days of the month have passed: all of a past month, none of a future one, the date's number in the current one. */
function daysElapsed(year: number, month: number, today: string): number {
  const now = parseIsoDate(today);
  const total = daysInMonth(year, month);
  if (year * 12 + month < now.year * 12 + now.month) return total;
  if (year * 12 + month > now.year * 12 + now.month) return 0;
  return now.day;
}

export async function getPlanProgress(year: number, month: number, now: Date = new Date()): Promise<PlanProgress> {
  const [plan, data] = await Promise.all([ProductionPlan.findOne({ year, month }).lean(), new ReportLoader().month(year, month)]);
  const actual = data.report.brigadeProductionTons.reduce((sum, tons) => sum + tons, 0);
  return planProgress(plan?.tons ?? null, actual, daysElapsed(year, month, localClock(now, config.timeZone).date), daysInMonth(year, month));
}

export async function savePlan(year: number, month: number, tons: number, userId: string): Promise<void> {
  await ProductionPlan.updateOne({ year, month }, { $set: { tons, updatedBy: userId } }, { upsert: true });
}
