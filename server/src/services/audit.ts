import type { SessionUser } from '../lib/auth.js';
import { AuditLog } from '../models/Period.js';
import { notifyAdmins } from './notifications.js';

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
  try {
    await notifyAdmins(user, action, entity, details);
  } catch (err) {
    process.stderr.write(`[notify] ${err instanceof Error ? err.message : String(err)}\n`);
  }
}
