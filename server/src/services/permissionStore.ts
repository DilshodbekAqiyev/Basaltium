// Loads and saves the permission grid. Reads are cached for a few seconds so a request costs no extra query;
// a save clears the cache of this instance, other instances catch up within the TTL.
import { PermissionConfig } from '../models/PermissionConfig.js';
import { cleanGrants, userGrants, type Grants, type PermAction } from '../domain/permissionRegistry.js';
import type { Role } from '../domain/types.js';

const CACHE_TTL_MS = 5_000;
const DOC_ID = 'main';

type SavedRoles = Partial<Record<Role, Record<string, PermAction[]>>>;

let cache: { at: number; roles: SavedRoles } | null = null;

export function invalidatePermissionCache(): void {
  cache = null;
}

export async function loadSavedRoles(): Promise<SavedRoles> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.roles;
  const doc = await PermissionConfig.findById(DOC_ID).lean();
  const raw = (doc?.roles ?? {}) as Record<string, unknown>;
  const roles: SavedRoles = {};
  for (const [role, grants] of Object.entries(raw)) roles[role as Role] = cleanGrants(grants);
  cache = { at: Date.now(), roles };
  return roles;
}

/** What one person may do: the role's grid with the person's own overrides on top. */
export async function grantsForUser(user: { role: Role; permissions?: unknown }): Promise<Grants> {
  const saved = await loadSavedRoles();
  return userGrants(user.role, saved[user.role], user.permissions);
}

/** Replaces the saved grants of one role (the full set the admin sees for it). */
export async function saveRoleGrants(role: Role, grants: Record<string, PermAction[]>): Promise<void> {
  await PermissionConfig.updateOne({ _id: DOC_ID }, { $set: { [`roles.${role}`]: grants } }, { upsert: true });
  invalidatePermissionCache();
}

/** Forgets the saved grants of one role, so it is back to the defaults. */
export async function resetRoleGrants(role: Role): Promise<void> {
  await PermissionConfig.updateOne({ _id: DOC_ID }, { $unset: { [`roles.${role}`]: '' } }, { upsert: true });
  invalidatePermissionCache();
}
