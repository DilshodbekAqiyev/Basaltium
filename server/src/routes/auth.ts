import { Router } from 'express';
import { z } from 'zod';
import { User, type UserDoc } from '../models/User.js';
import { AppError, ok, parse } from '../lib/http.js';
import {
  assertNotThrottled,
  burnPasswordCheck,
  clearLoginFailures,
  clearSession,
  currentUser,
  hashPassword,
  issueSession,
  recordLoginFailure,
  requireAuth,
  verifyPassword,
} from '../lib/auth.js';
import { audit } from '../services/audit.js';
import type { Role } from '../domain/types.js';
import { passwordSchema } from './schemas.js';

export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  brigade: number | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

type UserLike = Pick<UserDoc, 'username' | 'fullName' | 'role' | 'brigade' | 'active' | 'lastLoginAt'> & {
  _id: unknown;
  createdAt?: Date;
};

export function userToDto(user: UserLike): UserDto {
  return {
    id: String(user._id),
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    brigade: user.brigade ?? null,
    active: user.active ?? true,
    lastLoginAt: user.lastLoginAt ? new Date(user.lastLoginAt).toISOString() : null,
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : new Date(0).toISOString(),
  };
}

export const authRouter = Router();

const loginSchema = z.object({ username: z.string().trim().toLowerCase().min(1).max(60), password: z.string().min(1).max(128) });

authRouter.post('/login', async (req, res) => {
  const { username, password } = parse(loginSchema, req.body);
  const ip = req.ip ?? 'unknown';
  await assertNotThrottled(username, ip);
  const user = await User.findOne({ username }).select('+passwordHash');
  let valid = false;
  if (user && user.active) valid = await verifyPassword(password, user.passwordHash);
  else await burnPasswordCheck(password);
  if (!user || !valid) {
    await recordLoginFailure(username, ip);
    throw new AppError('UNAUTHENTICATED', "Login yoki parol noto'g'ri");
  }
  await clearLoginFailures(username);
  user.lastLoginAt = new Date();
  await user.save();
  issueSession(res, String(user._id), user.tokenVersion ?? 0);
  await audit({ id: String(user._id), username: user.username, fullName: user.fullName, role: user.role, brigade: null }, 'login', 'auth');
  ok(res, { user: userToDto(user) });
});

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  ok(res, {});
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(currentUser(req).id).lean();
  if (!user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring');
  ok(res, { user: userToDto(user) });
});

const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });

authRouter.put('/password', requireAuth, async (req, res) => {
  const body = parse(changePasswordSchema, req.body);
  const session = currentUser(req);
  const user = await User.findById(session.id).select('+passwordHash');
  if (!user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring');
  if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new AppError('VALIDATION', "Joriy parol noto'g'ri");
  }
  user.passwordHash = await hashPassword(body.newPassword);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs out every other device
  await user.save();
  issueSession(res, String(user._id), user.tokenVersion);
  await audit(session, 'password_change', 'user', { userId: session.id });
  ok(res, {});
});
