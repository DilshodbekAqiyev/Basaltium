// Raw materials that are about to run out: the stock on hand covers fewer days than LOW_COVER_DAYS at the pace the
// month has used them. Each shortage is announced to the administrators once, and again only after it has recovered.
import { config } from '../config.js';
import { localClock, parseIsoDate } from '../domain/time.js';
import { StockAlert } from '../models/StockAlert.js';
import { alertRecipients, getAlerts } from './alerts.js';
import { rawCover } from './insights.js';
import { deliverToRecipients } from './notifications.js';
import { ReportLoader } from './reports.js';
/** The first days of a month say too little about the daily use: no alert before this day. */
const MIN_DAY_OF_MONTH = 3;
/** Checks triggered by saves run at most this often per server instance. */
const MIN_CHECK_GAP_MS = 10 * 60_000;

export interface LowRaw {
  id: string;
  name: string;
  unit: string;
  closing: number;
  daysLeft: number;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** The raw materials whose stock covers fewer days than the administrator's limit (3 by default) as of `date`. */
export async function findLowRaws(date: string): Promise<LowRaw[]> {
  const { year, month, day } = parseIsoDate(date);
  if (day < MIN_DAY_OF_MONTH) return [];
  const [data, alerts] = await Promise.all([new ReportLoader().month(year, month), getAlerts()]);
  const limit = alerts.lowStock.coverDays;
  return rawCover(data, day)
    .filter((r): r is typeof r & { daysLeft: number } => r.daysLeft !== null && r.daysLeft < limit)
    .map((r) => ({ id: r.id, name: r.name, unit: r.unit, closing: r.closing, daysLeft: r.daysLeft }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export const lowRawLine = (r: LowRaw): string => `• ${r.name}: ${round1(Math.max(r.closing, 0))} ${r.unit} qoldi (~${round1(r.daysLeft)} kunlik)`;

/**
 * Warns the administrators about raw materials that just became low. Shortages already announced are skipped;
 * materials that recovered are forgotten, so a later shortage is announced again. Returns how many were announced.
 */
export async function checkLowStock(date: string): Promise<number> {
  if (!(await getAlerts()).lowStock.enabled) return 0;
  const low = await findLowRaws(date);
  const known = new Set((await StockAlert.find().select('item').lean()).map((row) => row.item));
  const lowIds = new Set(low.map((r) => r.id));
  const recovered = [...known].filter((id) => !lowIds.has(id));
  if (recovered.length > 0) await StockAlert.deleteMany({ item: { $in: recovered } });

  // Claim each new shortage first: a second check running at the same moment must not announce it again.
  const fresh: LowRaw[] = [];
  for (const raw of low.filter((r) => !known.has(r.id))) {
    const claim = await StockAlert.updateOne({ item: raw.id }, { $setOnInsert: { since: new Date() } }, { upsert: true });
    if (claim.upsertedCount > 0) fresh.push(raw);
  }
  if (fresh.length === 0) return 0;

  const lines = fresh.map(lowRawLine).join('\n');
  await deliverToRecipients(await alertRecipients('lowStock'), {
    title: 'Xom ashyo kam qoldi',
    body: lines,
    action: 'alert',
    entity: 'stock',
    telegramText: `⚠️ Xom ashyo kam qoldi\n${lines}`,
  });
  return fresh.length;
}

let lastCheckAt = 0;

/** The check after a save of stock-changing data: throttled, never throws, so it cannot fail the save. */
export async function checkLowStockSoon(now: Date = new Date()): Promise<void> {
  if (now.getTime() - lastCheckAt < MIN_CHECK_GAP_MS) return;
  lastCheckAt = now.getTime();
  try {
    await checkLowStock(localClock(now, config.timeZone).date);
  } catch (error) {
    process.stderr.write(`[low-stock] ${error instanceof Error ? error.message : String(error)}\n`);
  }
}
