import type { SessionUser } from '../lib/auth.js';
import { AuditLog } from '../models/Period.js';
import { checkLowStockSoon } from './lowStock.js';
import { notifyAdmins } from './notifications.js';

/** Changes of these records use up or bring in raw material, so the stock is checked after them. */
const STOCK_MOVING_ENTITIES = new Set(['shift_report', 'receipt']);

/**
 * Best-effort audit trail; a failed audit write never fails the user's request. Every audited change is also announced
 * to the administrators (in the app and in Telegram), and that too can fail without failing the request.
 */
export async function audit(user: SessionUser | null, action: string, entity: string, details: object = {}): Promise<void> {
  try {
    await AuditLog.create({ user: user?.id ?? null, username: user?.username ?? '', action, entity, details });
  } catch (err) {
    process.stderr.write(`[audit] ${err instanceof Error ? err.message : String(err)}\n`);
  }
  // Together, so the two waits do not add up: both are bounded and neither can fail the request.
  await Promise.all([
    notifyAdmins(user, action, entity, details).catch((err: unknown) => {
      process.stderr.write(`[notify] ${err instanceof Error ? err.message : String(err)}\n`);
    }),
    STOCK_MOVING_ENTITIES.has(entity) && action !== 'export' ? checkLowStockSoon() : Promise.resolve(),
  ]);
}
