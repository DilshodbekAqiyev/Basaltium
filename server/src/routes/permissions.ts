// The permission grid: what every role (and every person, on top of the role) may do. Read and saved by the admin
// screen; the list of things that can be granted lives in domain/permissionRegistry.ts.
import { Router } from 'express';
import { z } from 'zod';
import { AppError, ok, parse } from '../lib/http.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { User } from '../models/User.js';
import { ROLES, type Role } from '../domain/types.js';
import { PERMISSIONS, PERMISSION_GROUPS, assignableRoles, cleanGrants, roleGrants, userGrants, type Grants, type PermAction } from '../domain/permissionRegistry.js';
import { loadSavedRoles, resetRoleGrants, saveRoleGrants } from '../services/permissionStore.js';
import { audit } from '../services/audit.js';
import { objectIdSchema } from './schemas.js';

export interface PermissionUserRow {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  active: boolean;
  /** Keys this person has changed from their role (sparse); empty = follows the role. */
  overrides: Record<string, PermAction[]>;
  /** What the person may do after the overrides. */
  effective: Grants;
}

export interface PermissionGridDto {
  groups: typeof PERMISSION_GROUPS;
  permissions: typeof PERMISSIONS;
  roles: { role: Role; grants: Grants; customized: boolean }[];
  users: PermissionUserRow[];
}

const sameActions = (a: readonly PermAction[] | undefined, b: readonly PermAction[] | undefined): boolean => (a ?? []).join() === (b ?? []).join();

async function buildGrid(): Promise<PermissionGridDto> {
  const [saved, users] = await Promise.all([loadSavedRoles(), User.find().sort({ fullName: 1 }).lean()]);
  return {
    groups: PERMISSION_GROUPS,
    permissions: PERMISSIONS,
    roles: assignableRoles().map((role) => ({ role, grants: roleGrants(role, saved[role]), customized: saved[role] !== undefined })),
    users: users.map((u) => ({
      id: String(u._id),
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      active: u.active ?? true,
      overrides: cleanGrants(u.permissions),
      effective: userGrants(u.role, saved[u.role], u.permissions),
    })),
  };
}

const roleParams = z.object({ role: z.enum(ROLES) });
const grantsSchema = z.record(z.string(), z.array(z.string()));

function assertEditableRole(role: Role): void {
  if (role === 'superadmin') throw new AppError('VALIDATION', "Adminning ruxsatlarini o'zgartirib bo'lmaydi").withKey('srv.perm.adminLocked');
}

export const permissionsRouter = Router();

permissionsRouter.get('/', requirePerm('permissions', 'read'), async (_req, res) => {
  ok(res, await buildGrid());
});

// Saves the full set a role is shown with (the grid sends every row, so a key added later keeps its defaults until saved).
permissionsRouter.put('/roles/:role', requirePerm('permissions', 'update'), async (req, res) => {
  const { role } = parse(roleParams, req.params);
  assertEditableRole(role);
  const { grants } = parse(z.object({ grants: grantsSchema }), req.body);
  await saveRoleGrants(role, cleanGrants(grants));
  await audit(currentUser(req), 'update', 'permissions', { role });
  ok(res, await buildGrid());
});

permissionsRouter.delete('/roles/:role', requirePerm('permissions', 'update'), async (req, res) => {
  const { role } = parse(roleParams, req.params);
  assertEditableRole(role);
  await resetRoleGrants(role);
  await audit(currentUser(req), 'reset', 'permissions', { role });
  ok(res, await buildGrid());
});

// The grid sends what the person should be able to do; only the keys that differ from their role are stored.
permissionsRouter.put('/users/:id', requirePerm('permissions', 'update'), async (req, res) => {
  const { id } = parse(z.object({ id: objectIdSchema }), req.params);
  const { grants } = parse(z.object({ grants: grantsSchema.nullable() }), req.body);
  const user = await User.findById(id);
  if (!user) throw new AppError('NOT_FOUND', 'Foydalanuvchi topilmadi').withKey('srv.nf.user');
  assertEditableRole(user.role);
  const saved = await loadSavedRoles();
  const base = roleGrants(user.role, saved[user.role]);
  const wanted = grants === null ? {} : cleanGrants(grants);
  const diff: Record<string, PermAction[]> = {};
  for (const [key, actions] of Object.entries(wanted)) if (!sameActions(actions, base[key])) diff[key] = actions;
  user.permissions = Object.keys(diff).length > 0 ? diff : null;
  user.markModified('permissions');
  await user.save();
  await audit(currentUser(req), 'update', 'permissions', { userId: id, username: user.username });
  ok(res, await buildGrid());
});
