// Who may write which entries. Pure function: the route gathers facts, this decides.
import type { SessionUser } from '../lib/auth.js';
import { isCoreBrigade, type BrigadeNumber } from '../domain/types.js';
import type { MessageParams } from '../lib/http.js';
import { isShiftAfter, type ShiftRef } from '../domain/time.js';

export interface ShiftWriteFacts {
  user: Pick<SessionUser, 'role' | 'brigade'>;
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

export function canWriteShift(f: ShiftWriteFacts): Decision {
  if (f.monthLocked) return deny("Bu oy yopilgan. O'zgartirish uchun superadmin oyni ochishi kerak", 'srv.perm.monthLocked');
  if (f.user.role === 'superadmin') return allow;
  if (f.user.role !== 'brigadier') return deny("Sizda faqat ko'rish huquqi bor", 'srv.perm.viewOnly');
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
  // The superadmin and the read-only viewers (director, warehouse manager) see every brigade.
  if (user.role !== 'brigadier' || user.brigade === brigade) return true;
  return open.has(user.brigade ?? 0) && open.has(brigade);
}

/**
 * Attendance sheet (табел): the superadmin, the production director, the HR head and the general director read
 * every brigade; a brigadier reads only the own brigade.
 */
export function canReadAttendance(user: Pick<SessionUser, 'role' | 'brigade'>, brigade: BrigadeNumber): boolean {
  if (user.role === 'brigadier') return user.brigade === brigade;
  return user.role === 'superadmin' || user.role === 'director' || user.role === 'hr' || user.role === 'ceo';
}

/** Only the superadmin and the brigade's own brigadier write the sheet. */
export function canWriteAttendance(user: Pick<SessionUser, 'role' | 'brigade'>, brigade: BrigadeNumber): Decision {
  if (user.role === 'superadmin') return allow;
  if (user.role !== 'brigadier') return deny("Tabelni faqat brigadir va admin o'zgartiradi", 'srv.perm.attendanceRole');
  if (user.brigade !== brigade) return deny("Boshqa brigadaning tabelini o'zgartira olmaysiz", 'srv.perm.attendanceOther');
  return allow;
}

/** Raw-material receipts (the intake ledger): the superadmin and the production director. The warehouse manager only reads them. */
export function canWriteReceipts(user: Pick<SessionUser, 'role'>, monthLocked: boolean): Decision {
  if (monthLocked) return deny("Bu oy yopilgan. O'zgartirish uchun superadmin oyni ochishi kerak", 'srv.perm.monthLocked');
  if (user.role !== 'superadmin' && user.role !== 'director') {
    return deny("Xom ashyo kirimini faqat admin va ishlab chiqarish direktori kiritadi", 'srv.perm.receiptsRole');
  }
  return allow;
}

/** The daily warehouse form (raw-material intake): the superadmin and the production director (who only ever writes the intake, see below). */
export function canWriteWarehouse(user: Pick<SessionUser, 'role'>, monthLocked: boolean): Decision {
  if (monthLocked) return deny("Bu oy yopilgan. O'zgartirish uchun superadmin oyni ochishi kerak", 'srv.perm.monthLocked');
  if (user.role !== 'superadmin' && user.role !== 'director') return deny("Ombor ma'lumotlarini faqat superadmin va ishlab chiqarish direktori kiritadi", 'srv.perm.warehouseRole');
  return allow;
}

/** Finished-goods sales (СОТУВ) of the daily form stay with the superadmin: the director's save leaves them untouched. */
export function canWriteProductSales(user: Pick<SessionUser, 'role'>): boolean {
  return user.role === 'superadmin';
}

/** The internal warehouse (spare parts) is entered and edited by its owner and the superadmin; the directors only read it. */
export function canWriteSpares(user: Pick<SessionUser, 'role'>): boolean {
  return user.role === 'superadmin' || user.role === 'spares';
}

/** The dashboard's warehouse part (stock and sales figures, with money) is for the superadmin, the production director and the general director. */
export function canSeeWarehouseStats(user: Pick<SessionUser, 'role'>): boolean {
  return user.role === 'superadmin' || user.role === 'director' || user.role === 'ceo';
}

/** The dashboard's stock and sales cards: everyone above plus the warehouse manager, who answers for finished goods and sales. */
export function canSeeFinishedGoods(user: Pick<SessionUser, 'role'>): boolean {
  return canSeeWarehouseStats(user) || user.role === 'warehouse';
}

/** Pay (hourly rates, wages, the monthly fund): the superadmin, the production director and the general director see it; nobody else. */
export function canSeePay(user: Pick<SessionUser, 'role'>): boolean {
  return user.role === 'superadmin' || user.role === 'director' || user.role === 'ceo';
}

/** Hourly rates and overtime hours are typed in by the superadmin and the production director (the general director only reads). */
export function canEditPay(user: Pick<SessionUser, 'role'>): boolean {
  return user.role === 'superadmin' || user.role === 'director';
}

/** Sales (nakladnoy): the superadmin, the warehouse manager and the sales department record, edit and cancel them. */
export function canWriteSales(user: Pick<SessionUser, 'role'>, monthLocked: boolean): Decision {
  if (monthLocked) return deny("Bu oy yopilgan. O'zgartirish uchun superadmin oyni ochishi kerak", 'srv.perm.monthLocked');
  if (user.role !== 'superadmin' && user.role !== 'warehouse' && user.role !== 'sales') {
    return deny("Sotuvni faqat admin, ombor mudiri va sotuv bo'limi kiritadi", 'srv.perm.salesRole');
  }
  return allow;
}
