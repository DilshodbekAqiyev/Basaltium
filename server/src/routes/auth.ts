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
import { pollLogin, startLogin, telegramEnabled } from '../services/telegram.js';
import type { Role } from '../domain/types.js';
import type { Grants } from '../domain/permissionRegistry.js';
import { grantsForUser } from '../services/permissionStore.js';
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
  /** What the person may do (role grid plus own overrides); sent with the session user so menus and buttons follow it. */
  permissions?: Grants;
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

/** The user as the signed-in app needs it: with the grants that decide every menu and button. */
export async function sessionUserDto(user: UserLike & { permissions?: unknown }): Promise<UserDto> {
  return { ...userToDto(user), permissions: await grantsForUser(user) };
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
    throw new AppError('UNAUTHENTICATED', "Login yoki parol noto'g'ri").withKey('err.badLogin');
  }
  await clearLoginFailures(username);
  user.lastLoginAt = new Date();
  await user.save();
  const token = issueSession(res, String(user._id), user.tokenVersion ?? 0);
  await audit({ id: String(user._id), username: user.username, fullName: user.fullName, role: user.role, brigade: null }, 'login', 'auth');
  // The mobile app keeps the token itself (native cookie storage is unreliable) and sends it as a Bearer header.
  const dto = await sessionUserDto(user);
  ok(res, req.get('x-client') === 'mobile' ? { user: dto, token } : { user: dto });
});

// Sign in with a Telegram account that was linked from the profile: the browser opens the bot link, the person confirms
// there (seeing the IP and device that asked), and the waiting browser picks the session up.
authRouter.get('/telegram/config', (_req, res) => {
  ok(res, { enabled: telegramEnabled() });
});

authRouter.post('/telegram/start', async (req, res) => {
  if (!telegramEnabled()) throw new AppError('VALIDATION', 'Telegram bot hali sozlanmagan').withKey('err.telegramOff');
  const device = `IP: ${req.ip ?? "noma'lum"}\nQurilma: ${(req.get('user-agent') ?? '').slice(0, 80) || "noma'lum"}`;
  ok(res, await startLogin(device));
});

const telegramPollSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/) });

authRouter.get('/telegram/poll', async (req, res) => {
  const { token } = parse(telegramPollSchema, req.query);
  const poll = await pollLogin(token);
  if (poll.status !== 'done') return ok(res, { status: poll.status });
  const user = await User.findById(poll.userId);
  if (!user || !user.active) throw new AppError('UNAUTHENTICATED', 'Hisob faol emas').withKey('err.inactive');
  user.lastLoginAt = new Date();
  await user.save();
  issueSession(res, String(user._id), user.tokenVersion ?? 0);
  await audit({ id: String(user._id), username: user.username, fullName: user.fullName, role: user.role, brigade: null }, 'login', 'auth', { via: 'telegram' });
  ok(res, { status: 'done', user: await sessionUserDto(user) });
});

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  ok(res, {});
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(currentUser(req).id).lean();
  if (!user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  ok(res, { user: await sessionUserDto(user) });
});

const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });

authRouter.put('/password', requireAuth, async (req, res) => {
  const body = parse(changePasswordSchema, req.body);
  const session = currentUser(req);
  const user = await User.findById(session.id).select('+passwordHash');
  if (!user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new AppError('VALIDATION', "Joriy parol noto'g'ri").withKey('err.wrongPassword');
  }
  user.passwordHash = await hashPassword(body.newPassword);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs out every other device
  await user.save();
  issueSession(res, String(user._id), user.tokenVersion);
  await audit(session, 'password_change', 'user', { userId: session.id });
  ok(res, {});
});
