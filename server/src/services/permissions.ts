// Who may write which entries. Pure functions: the route gathers facts, this decides. What a person may do at all
// comes from the permission grid (domain/permissionRegistry.ts, editable by the admin); what stays here are the
// rules that depend on the entry itself (the brigade, the shift, a locked month).
import type { SessionUser } from '../lib/auth.js';
import { isCoreBrigade, type BrigadeNumber } from '../domain/types.js';
import { can, type PermAction } from '../domain/permissionRegistry.js';
import type { MessageParams } from '../lib/http.js';
import { isShiftAfter, type ShiftRef } from '../domain/time.js';

type Person = Pick<SessionUser, 'role' | 'perms'>;
type BrigadePerson = Pick<SessionUser, 'role' | 'perms' | 'brigade'>;

export interface ShiftWriteFacts {
  user: BrigadePerson;
  target: ShiftRef & { brigade: BrigadeNumber };
  scheduledBrigade: BrigadeNumber | null;
  monthLocked: boolean;
  now: ShiftRef;
}

export interface Decision {
  allowed: boolean;
  reason: string | null;
  /** Translation key of `reason` (the Uzbek text stays as the fallback), with its {placeholders}. */
  reasonKey?: string;
  reasonParams?: MessageParams;
}

const allow: Decision = { allowed: true, reason: null };
const deny = (reason: string, reasonKey: string, reasonParams?: MessageParams): Decision => ({ allowed: false, reason, reasonKey, reasonParams });
const monthLocked = (): Decision => deny("Bu oy yopilgan. O'zgartirish uchun superadmin oyni ochishi kerak", 'srv.perm.monthLocked');

/** A brigadier is tied to the own brigade; any other role holding the permission writes every brigade's entries. */
const isBrigadeBound = (user: Pick<SessionUser, 'role'>): boolean => user.role === 'brigadier';

export function canWriteShift(f: ShiftWriteFacts): Decision {
  if (f.monthLocked) return monthLocked();
  if (f.user.role === 'superadmin') return allow;
  if (!can(f.user, 'shifts', 'update')) return deny("Sizda faqat ko'rish huquqi bor", 'srv.perm.viewOnly');
  if (!isBrigadeBound(f.user)) return allow;
  if (f.user.brigade === null) return deny('Sizga brigada biriktirilmagan', 'srv.perm.noBrigade');
  if (f.user.brigade !== f.target.brigade) return deny("Boshqa brigadaning ma'lumotlarini o'zgartira olmaysiz", 'srv.perm.otherBrigadeEdit');
  if (isShiftAfter(f.target, f.now)) return deny("Hali boshlanmagan smena uchun ma'lumot kiritib bo'lmaydi", 'srv.perm.shiftNotStarted');
  // Test brigades are never scheduled: they may fill any shift that has started, like an unscheduled one.
  if (isCoreBrigade(f.target.brigade) && f.scheduledBrigade !== null && f.scheduledBrigade !== f.target.brigade) {
    return deny(`Jadval bo'yicha bu smenada ${f.scheduledBrigade}-brigada ishlaydi`, 'srv.perm.scheduledOther', { brigade: f.scheduledBrigade });
  }
  return allow;
}

/**
 * Brigadiers of open brigades (core ones and added ones shown in reports) may view each other's
 * shifts read-only. A hidden added brigade is sandboxed both ways: its brigadier sees only its own
 * shifts, and nobody else but the superadmin sees them.
 */
export function canReadShift(user: Pick<SessionUser, 'role' | 'brigade'>, brigade: BrigadeNumber, open: ReadonlySet<number>): boolean {
  // Everyone but a brigadier sees every brigade (the route guard already checked they may read shifts at all).
  if (user.role !== 'brigadier' || user.brigade === brigade) return true;
  return open.has(user.brigade ?? 0) && open.has(brigade);
}

/** Attendance sheet (табел): a brigadier reads only the own brigade; anyone else holding the permission reads every brigade. */
export function canReadAttendance(user: BrigadePerson, brigade: BrigadeNumber): boolean {
  if (!can(user, 'attendance', 'read')) return false;
  return !isBrigadeBound(user) || user.brigade === brigade;
}

/** Writes to the sheet: whoever holds the permission; a brigadier only for the own brigade. */
export function canWriteAttendance(user: BrigadePerson, brigade: BrigadeNumber): Decision {
  if (user.role === 'superadmin') return allow;
  if (!can(user, 'attendance', 'update')) return deny("Tabelni faqat brigadir va admin o'zgartiradi", 'srv.perm.attendanceRole');
  if (isBrigadeBound(user) && user.brigade !== brigade) return deny("Boshqa brigadaning tabelini o'zgartira olmaysiz", 'srv.perm.attendanceOther');
  return allow;
}

/** Raw-material receipts (the intake ledger); `action` is what the request does. */
export function canWriteReceipts(user: Person, locked: boolean, action: Exclude<PermAction, 'read'> = 'create'): Decision {
  if (locked) return monthLocked();
  if (!can(user, 'receipts', action)) return deny("Xom ashyo kirimini faqat admin va ishlab chiqarish direktori kiritadi", 'srv.perm.receiptsRole');
  return allow;
}

/** The daily warehouse form (raw-material intake). */
export function canWriteWarehouse(user: Person, locked: boolean): Decision {
  if (locked) return monthLocked();
  if (!can(user, 'warehouse', 'update')) return deny("Ombor ma'lumotlarini faqat superadmin va ishlab chiqarish direktori kiritadi", 'srv.perm.warehouseRole');
  return allow;
}

/** Finished-goods sales (СОТУВ) column of the daily form: a save without this permission leaves it untouched. */
export function canWriteProductSales(user: Person): boolean {
  return can(user, 'warehouse.productSales', 'update');
}

/** The dashboard's insights (extra statistics, with money). */
export function canSeeWarehouseStats(user: Person): boolean {
  return can(user, 'dashboard.insights', 'read');
}

/** The dashboard's stock and sales cards. */
export function canSeeFinishedGoods(user: Person): boolean {
  return can(user, 'dashboard.finished', 'read');
}

/** Pay (hourly rates, wages, the monthly fund). */
export function canSeePay(user: Person): boolean {
  return can(user, 'pay', 'read');
}

/** Hourly rates and overtime hours are typed in by whoever holds the update permission on pay. */
export function canEditPay(user: Person): boolean {
  return can(user, 'pay', 'update');
}

/** Sales (nakladnoy): `action` is what the request does (record, edit or cancel, delete). */
export function canWriteSales(user: Person, locked: boolean, action: Exclude<PermAction, 'read'> = 'create'): Decision {
  if (locked) return monthLocked();
  if (!can(user, 'sales', action)) return deny("Sotuvni faqat admin, ombor mudiri va sotuv bo'limi kiritadi", 'srv.perm.salesRole');
  return allow;
}
