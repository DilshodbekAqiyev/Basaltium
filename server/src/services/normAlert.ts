// After a shift report is saved: raw materials used per ton above their norm by more than the administrator's limit are
// announced to the people the administrator chose. One announcement per shift; a later correction is not announced again.
import { Entry } from '../models/Entry.js';
import { ReminderLog } from '../models/Telegram.js';
import type { Shift } from '../domain/types.js';
import { alertRecipients, getAlerts } from './alerts.js';
import { listProducts, listRaws } from './catalog.js';
import { tonsPerPack } from './insights.js';
import { deliverToRecipients } from './notifications.js';

const SHIFT_LABEL: Record<Shift, string> = { day: 'kunduzgi', night: 'tungi' };
const round1 = (value: number): number => Math.round(value * 10) / 10;

export interface ShiftRefWithBrigade {
  date: string;
  shift: Shift;
  brigade: number;
}

export interface NormExcess {
  name: string;
  unit: string;
  norm: number;
  actual: number;
  deltaPct: number;
}

/** The raw materials this shift used above their norm by more than `thresholdPct` percent (per ton made). */
export async function findNormExcess(ref: ShiftRefWithBrigade, thresholdPct: number): Promise<NormExcess[]> {
  const [rows, raws, products] = await Promise.all([
    Entry.find({ date: ref.date, shift: ref.shift, brigade: ref.brigade, kind: { $in: ['raw_use', 'product_out'] } }).select('kind item qty').lean(),
    listRaws(),
    listProducts(),
  ]);
  const perPack = new Map(products.map((p) => [p.id, tonsPerPack(p)]));
  const tons = rows.filter((r) => r.kind === 'product_out').reduce((sum, r) => sum + r.qty * (perPack.get(String(r.item)) ?? 0), 0);
  if (tons <= 0) return [];
  const used = new Map<string, number>();
  for (const row of rows.filter((r) => r.kind === 'raw_use')) used.set(String(row.item), (used.get(String(row.item)) ?? 0) + row.qty);

  const out: NormExcess[] = [];
  for (const raw of raws) {
    const quantity = used.get(raw.id);
    if (quantity === undefined || raw.norm === null || raw.norm <= 0 || raw.normDisplay !== 'number') continue;
    const actual = quantity / tons;
    const deltaPct = ((actual - raw.norm) / raw.norm) * 100;
    if (deltaPct > thresholdPct) out.push({ name: raw.name, unit: raw.unit, norm: raw.norm, actual, deltaPct });
  }
  return out.sort((a, b) => b.deltaPct - a.deltaPct);
}

/** Announces a shift's norm excess once. Returns how many raw materials were announced. */
export async function checkShiftNorms(ref: ShiftRefWithBrigade): Promise<number> {
  const rule = (await getAlerts()).normDeviation;
  if (!rule.enabled) return 0;
  const excess = await findNormExcess(ref, rule.thresholdPct);
  if (excess.length === 0) return 0;

  // Claim the shift first: a second save at the same moment must not announce it twice.
  const claim = await ReminderLog.updateOne({ key: `norm|${ref.date}|${ref.shift}|${ref.brigade}` }, { $setOnInsert: { key: `norm|${ref.date}|${ref.shift}|${ref.brigade}` } }, { upsert: true });
  if (claim.upsertedCount === 0) return 0;

  const head = `${ref.brigade}-brigada, ${ref.date} ${SHIFT_LABEL[ref.shift]} smena`;
  const lines = excess.map((e) => `• ${e.name}: ${round1(e.actual)} ${e.unit}/t (me'yor ${round1(e.norm)}, +${round1(e.deltaPct)}%)`).join('\n');
  await deliverToRecipients(await alertRecipients('normDeviation'), {
    title: "Me'yordan ortiqcha sarf",
    body: `${head}\n${lines}`,
    action: 'alert',
    entity: 'norm',
    telegramText: `⚠️ Me'yordan ortiqcha sarf\n${head}\n${lines}`,
  });
  return excess.length;
}

/** The check after a shift report is saved: never throws, so it cannot fail the save. */
export async function checkShiftNormsSoon(ref: ShiftRefWithBrigade): Promise<void> {
  try {
    await checkShiftNorms(ref);
  } catch (error) {
    process.stderr.write(`[norm-alert] ${error instanceof Error ? error.message : String(error)}\n`);
  }
}
