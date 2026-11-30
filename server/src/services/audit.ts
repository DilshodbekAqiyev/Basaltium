import type { SessionUser } from '../lib/auth.js';
import { AuditLog } from '../models/Period.js';

/** Best-effort audit trail; a failed audit write never fails the user's request. */
export async function audit(user: SessionUser | null, action: string, entity: string, details: object = {}): Promise<void> {
  try {
    await AuditLog.create({ user: user?.id ?? null, username: user?.username ?? '', action, entity, details });
  } catch (err) {
    process.stderr.write(`[audit] ${err instanceof Error ? err.message : String(err)}\n`);
  }
}
