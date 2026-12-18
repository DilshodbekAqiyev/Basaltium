// A shift report that is still missing some time after its shift ended: the scheduled brigade's brigadiers and the
// administrators are told. The delay is the administrator's setting. The check runs from the shift crons and, so the
// delay is honoured between them, from the app's own polling (throttled).
import { config } from '../config.js';
import { addDays, localClock, parseIsoDate, type ShiftRef } from '../domain/time.js';
import { Entry } from '../models/Entry.js';
import { ShiftAssignment } from '../models/Period.js';
import { ReminderLog } from '../models/Telegram.js';
import { User } from '../models/User.js';
import { getAlerts } from './alerts.js';
import { deliverToRecipients } from './notifications.js';
import { lastEndedShift } from './telegram.js';

const SHIFT_LABEL: Record<ShiftRef['shift'], string> = { day: 'kunduzgi', night: 'tungi' };
const DAY_SHIFT_END_HOUR = 20;
const NIGHT_SHIFT_END_HOUR = 8;
/** A shift that ended longer ago than this is no longer chased. */
const MAX_AGE_MINUTES = 24 * 60;
/** The checks the app's polling triggers run at most this often per server instance. */
const MIN_CHECK_GAP_MS = 5 * 60_000;

/** The shift before `ref`: the night before a day shift, the day of the same date before a night shift. */
const shiftBefore = (ref: ShiftRef): ShiftRef => (ref.shift === 'day' ? { date: addDays(ref.date, -1), shift: 'night' } : { date: ref.date, shift: 'day' });

/** Wall-clock minutes (factory time zone) as a comparable number. */
function wallMinutes(date: string, hour: number, minute = 0): number {
  const { year, month, day } = parseIsoDate(date);
  return Date.UTC(year, month - 1, day, hour, minute) / 60_000;
}

/** Minutes since `ref` ended, in factory time. */
export function minutesSinceShiftEnd(ref: ShiftRef, now: Date): number {
  const clock = localClock(now, config.timeZone);
  const end = ref.shift === 'day' ? wallMinutes(ref.date, DAY_SHIFT_END_HOUR) : wallMinutes(addDays(ref.date, 1), NIGHT_SHIFT_END_HOUR);
  return wallMinutes(clock.date, clock.hour, clock.minute) - end;
}

export interface LateShiftResult {
  checked: number;
  announced: number;
}

/** Announces every recently ended shift whose scheduled brigade has reported nothing and whose delay has passed. */
export async function checkLateShifts(now: Date = new Date()): Promise<LateShiftResult> {
  const rule = (await getAlerts()).lateShift;
  const result: LateShiftResult = { checked: 0, announced: 0 };
  if (!rule.enabled) return result;

  const latest = lastEndedShift(now);
  for (const ref of [latest, shiftBefore(latest)]) {
    const age = minutesSinceShiftEnd(ref, now);
    if (age < rule.delayMinutes || age > MAX_AGE_MINUTES) continue;
    const assignment = await ShiftAssignment.findOne({ date: ref.date, shift: ref.shift }).lean();
    if (!assignment) continue;
    result.checked += 1;
    const brigade = assignment.brigade;
    const reported = await Entry.exists({ date: ref.date, shift: ref.shift, brigade, kind: { $in: ['raw_use', 'product_out'] } });
    if (reported) continue;

    // Claim the shift first: a second check at the same moment must not announce it again.
    const key = `late|${ref.date}|${ref.shift}|${brigade}`;
    const claim = await ReminderLog.updateOne({ key }, { $setOnInsert: { key } }, { upsert: true });
    if (claim.upsertedCount === 0) continue;

    const people = await User.find({ active: true, $or: [{ role: 'superadmin' }, { role: 'brigadier', brigade }] }).select('telegramChatId').lean();
    const hours = Math.floor(age / 60);
    const waited = hours > 0 ? `${hours} soat ${age % 60} daqiqa` : `${age} daqiqa`;
    const body = `${brigade}-brigada, ${ref.date} ${SHIFT_LABEL[ref.shift]} smena tugaganiga ${waited} bo'ldi, hisobot kiritilmagan.`;
    const link = config.appUrl ? `\n\n${config.appUrl}/shift` : '';
    await deliverToRecipients(people, { title: 'Smena hisoboti kiritilmagan', body, action: 'alert', entity: 'shift_late', telegramText: `⏰ Smena hisoboti kiritilmagan\n${body}${link}` });
    result.announced += 1;
  }
  return result;
}

let lastCheckAt = 0;

/** The check the app's polling triggers: throttled, never throws. */
export async function checkLateShiftsSoon(now: Date = new Date()): Promise<void> {
  if (now.getTime() - lastCheckAt < MIN_CHECK_GAP_MS) return;
  lastCheckAt = now.getTime();
  try {
    await checkLateShifts(now);
  } catch (error) {
    process.stderr.write(`[late-shift] ${error instanceof Error ? error.message : String(error)}\n`);
  }
}
