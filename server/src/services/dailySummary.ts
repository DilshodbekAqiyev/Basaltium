// The administrators' daily summary: what the plant made, sold and has in stock on the day that just ended, and which
// raw materials are running out. Sent every morning (Vercel Cron) once both shifts of the day are over.
import { config } from '../config.js';
import { addDays, localClock } from '../domain/time.js';
import { BRIGADE_NUMBERS } from '../domain/types.js';
import { Entry } from '../models/Entry.js';
import { Sale } from '../models/Sale.js';
import { ReminderLog } from '../models/Telegram.js';
import { unapprovedProductionFilter } from './approvalFilter.js';
import { listProducts } from './catalog.js';
import { tonsPerPack } from './insights.js';
import { findLowRaws, lowRawLine, type LowRaw } from './lowStock.js';
import { deliverToAdmins } from './notifications.js';
import { viewsOf } from './sales.js';
import { finishedGoodsStock } from './stock.js';
import { telegramEnabled } from './telegram.js';

export interface DailySummary {
  date: string;
  tons: number;
  packs: number;
  byBrigade: { brigade: number; tons: number }[];
  sales: { count: number; packs: number; tons: number; amount: number | null };
  stock: { tons: number; packs: number };
  lowRaws: LowRaw[];
}

const sum = (values: readonly number[]): number => values.reduce((acc, v) => acc + v, 0);

/** "2026-12-14" → "14.12.2026". */
const displayDate = (iso: string): string => iso.split('-').reverse().join('.');

const fmt = (value: number, digits = 0): string => value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).replace(/,/g, ' ');

/** What the core brigades made on `date`: packs and tons per brigade. */
async function production(date: string): Promise<Pick<DailySummary, 'tons' | 'packs' | 'byBrigade'>> {
  const unapproved = await unapprovedProductionFilter();
  const [rows, products] = await Promise.all([
    Entry.aggregate<{ _id: { brigade: number; item: unknown }; qty: number }>([
      { $match: { date, kind: 'product_out', brigade: { $in: [...BRIGADE_NUMBERS] }, ...unapproved } },
      { $group: { _id: { brigade: '$brigade', item: '$item' }, qty: { $sum: '$qty' } } },
    ]),
    listProducts(),
  ]);
  const perPack = new Map(products.map((p) => [p.id, tonsPerPack(p)]));
  const tonsOf = new Map<number, number>();
  for (const row of rows) tonsOf.set(row._id.brigade, (tonsOf.get(row._id.brigade) ?? 0) + row.qty * (perPack.get(String(row._id.item)) ?? 0));
  const byBrigade = BRIGADE_NUMBERS.map((brigade) => ({ brigade, tons: tonsOf.get(brigade) ?? 0 })).filter((b) => b.tons > 0);
  return { tons: sum(byBrigade.map((b) => b.tons)), packs: sum(rows.map((r) => r.qty)), byBrigade };
}

export async function buildDailySummary(date: string): Promise<DailySummary> {
  const [made, saleDocs, stock, lowRaws] = await Promise.all([
    production(date),
    Sale.find({ date, status: 'active' }).lean(),
    finishedGoodsStock(date),
    findLowRaws(date),
  ]);
  const sales = await viewsOf(saleDocs);
  const amounts = sales.map((s) => s.totals.amount).filter((a): a is number => a !== null);
  return {
    date,
    ...made,
    sales: {
      count: sales.length,
      packs: sum(sales.map((s) => s.totals.packs)),
      tons: sum(sales.map((s) => s.totals.tons)),
      amount: amounts.length ? sum(amounts) : null,
    },
    stock: { tons: stock.totals.tons, packs: stock.totals.balance },
    lowRaws,
  };
}

/** The summary as lines of plain text (the first line is the headline), shared by the app and Telegram. */
export function summaryLines(s: DailySummary): string[] {
  const lines = [`🏭 Ishlab chiqarildi: ${fmt(s.tons, 1)} t (${fmt(s.packs)} pachka)`];
  for (const b of s.byBrigade) lines.push(`   ${b.brigade}-brigada: ${fmt(b.tons, 1)} t`);
  const amount = s.sales.amount !== null ? `, ${fmt(s.sales.amount)} so'm` : '';
  lines.push(s.sales.count > 0 ? `💰 Sotuv: ${s.sales.count} ta nakladnoy, ${fmt(s.sales.packs)} pachka, ${fmt(s.sales.tons, 1)} t${amount}` : "💰 Sotuv: bo'lmadi");
  lines.push(`📦 Omborda tayyor mahsulot: ${fmt(s.stock.tons, 1)} t (${fmt(s.stock.packs)} pachka)`);
  if (s.lowRaws.length > 0) lines.push('', '⚠️ Xom ashyo kam qoldi:', ...s.lowRaws.map(lowRawLine));
  return lines;
}

export interface SummaryResult {
  date: string;
  skipped: 'disabled' | 'duplicate' | null;
}

/**
 * Sends the summary of the day before `now` to every administrator. The day is claimed first, so a repeated cron run
 * does not send it twice; `force` (the administrator's own test) skips that claim.
 */
export async function sendDailySummary(now: Date = new Date(), force = false): Promise<SummaryResult> {
  const date = addDays(localClock(now, config.timeZone).date, -1);
  if (!telegramEnabled() && !force) return { date, skipped: 'disabled' };
  if (!force) {
    const claim = await ReminderLog.updateOne({ key: `summary|${date}` }, { $setOnInsert: { key: `summary|${date}` } }, { upsert: true });
    if (claim.upsertedCount === 0) return { date, skipped: 'duplicate' };
  }
  const lines = summaryLines(await buildDailySummary(date));
  const title = `Kunlik xulosa · ${displayDate(date)}`;
  await deliverToAdmins({ title, body: lines.join('\n'), action: 'summary', entity: 'summary', telegramText: `📊 ${title}\n\n${lines.join('\n')}` });
  return { date, skipped: null };
}
