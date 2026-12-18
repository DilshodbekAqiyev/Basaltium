// Shared rules of the shift-bound records (downtime, scrap): who may write for or read which brigade, and who wrote a row.
import type { Actor } from '../lib/auth.js';
import { AppError } from '../lib/http.js';
import { User } from '../models/User.js';

/** A brigadier records only for the own brigade; everyone else with the grant (the director, the admin) for any. */
export function assertBrigadeAccess(user: Actor, brigade: number): void {
  if (user.role === 'brigadier' && user.brigade !== brigade) {
    throw new AppError('FORBIDDEN', "Boshqa brigada uchun yozib bo'lmaydi").withKey('srv.ops.otherBrigade');
  }
}

/** The brigade a reader is limited to: a brigadier sees the own brigade only; null = all brigades. */
export function visibleBrigade(user: Actor): number | null {
  return user.role === 'brigadier' ? (user.brigade ?? -1) : null;
}

/** Display names of the people who wrote rows, by id. */
export async function authorNames(ids: readonly unknown[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.map(String))];
  const users = unique.length ? await User.find({ _id: { $in: unique } }).select('fullName username').lean() : [];
  return new Map(users.map((u) => [String(u._id), u.fullName || u.username]));
}
