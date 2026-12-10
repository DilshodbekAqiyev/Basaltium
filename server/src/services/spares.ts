// Internal warehouse (spare parts): balances per item and the rule that a balance never goes below zero.
import type { Types } from 'mongoose';
import { AppError } from '../lib/http.js';
import { SpareItem, SpareMove, type SpareMoveKind } from '../models/Spare.js';

/** Quantities are kept to three decimals so that sums of kilograms and metres do not drift. */
export const roundQty = (qty: number): number => Math.round(qty * 1000) / 1000;

export interface MoveFigures {
  date: string;
  kind: SpareMoveKind;
  qty: number;
}

/** The first date on which the running balance would be negative, or null. Same-day receipts count before issues. */
export function firstNegativeDate(moves: readonly MoveFigures[]): string | null {
  const ordered = [...moves].sort((a, b) => (a.date === b.date ? (a.kind === b.kind ? 0 : a.kind === 'in' ? -1 : 1) : a.date < b.date ? -1 : 1));
  let balance = 0;
  for (const move of ordered) {
    balance = roundQty(balance + (move.kind === 'in' ? move.qty : -move.qty));
    if (balance < 0) return move.date;
  }
  return null;
}

/**
 * Throws when the item's history would go below zero after the change: `removeId` is a move being deleted or replaced,
 * `add` the move that takes its place (or a new one).
 */
export async function assertBalanceHolds(item: Types.ObjectId | string, change: { removeId?: string; add?: MoveFigures }): Promise<void> {
  const rows = await SpareMove.find({ item }, { date: 1, kind: 1, qty: 1 }).lean();
  const moves: MoveFigures[] = rows.filter((r) => String(r._id) !== change.removeId).map((r) => ({ date: r.date, kind: r.kind, qty: r.qty }));
  if (change.add) moves.push(change.add);
  const date = firstNegativeDate(moves);
  if (!date) return;
  const info = await SpareItem.findById(item, { name: 1, unit: 1 }).lean();
  throw new AppError('CONFLICT', `Qoldiq minusga tushadi (${date}): ${info?.name ?? 'ehtiyot qism'} omborda yetarli emas`).withKey('srv.spare.negative', { date, name: info?.name ?? 'ehtiyot qism' });
}

export interface SpareItemView {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  /** At the start of the month. */
  opening: number;
  /** Received and issued during the month. */
  in: number;
  out: number;
  /** At the end of the month. */
  closing: number;
  /** In stock now, over the whole history. */
  balance: number;
}

type Bucket = 'before' | 'month' | 'after';

/** One view per item with its month figures; an inactive item shows only while it still has stock or movement. */
export async function spareItemViews(year: number, month: number): Promise<SpareItemView[]> {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const [items, sums] = await Promise.all([
    SpareItem.find().sort({ name: 1 }).collation({ locale: 'en', strength: 2 }).lean(),
    SpareMove.aggregate<{ _id: { item: Types.ObjectId; kind: SpareMoveKind; when: Bucket }; qty: number }>([
      {
        $group: {
          _id: {
            item: '$item',
            kind: '$kind',
            when: { $cond: [{ $lt: ['$date', `${prefix}-01`] }, 'before', { $cond: [{ $lte: ['$date', `${prefix}-31`] }, 'month', 'after'] }] },
          },
          qty: { $sum: '$qty' },
        },
      },
    ]),
  ]);
  const total = (id: string, kind: SpareMoveKind, when: Bucket): number =>
    sums.find((s) => String(s._id.item) === id && s._id.kind === kind && s._id.when === when)?.qty ?? 0;
  const views: SpareItemView[] = items.map((item) => {
    const id = String(item._id);
    const opening = total(id, 'in', 'before') - total(id, 'out', 'before');
    const received = total(id, 'in', 'month');
    const issued = total(id, 'out', 'month');
    const closing = opening + received - issued;
    const balance = closing + total(id, 'in', 'after') - total(id, 'out', 'after');
    return {
      id,
      name: item.name,
      unit: item.unit,
      active: item.active !== false,
      opening: roundQty(opening),
      in: roundQty(received),
      out: roundQty(issued),
      closing: roundQty(closing),
      balance: roundQty(balance),
    };
  });
  return views.filter((v) => v.active || v.balance !== 0 || v.in !== 0 || v.out !== 0 || v.opening !== 0);
}
