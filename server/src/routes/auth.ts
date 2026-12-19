import { Router, type Request } from 'express';
import { z } from 'zod';
import { biometricStatus, deviceCount, enrollDevice, revokeDevices, userOfDevice } from '../services/biometric.js';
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
  LOGIN_FAILURE_LIMIT,
  needsRehash,
  recordLoginFailure,
  requireAuth,
  revokeCurrentSession,
  verifyPassword,
} from '../lib/auth.js';
import { deliverToAdmins } from '../services/notifications.js';
import { consumeLimit } from '../lib/security.js';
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

// Shared across server instances (lib/security.ts). The poll is called every couple of seconds while a person waits in Telegram.
const TELEGRAM_WINDOW_MS = 10 * 60_000;
const TELEGRAM_START_LIMIT = 20;
const TELEGRAM_POLL_LIMIT = 1_200;
const PASSWORD_WINDOW_MS = 15 * 60_000;
const PASSWORD_CHANGE_LIMIT = 10;

const loginSchema = z.object({ username: z.string().trim().toLowerCase().min(1).max(60), password: z.string().min(1).max(128) });

/** Tells the administrators that a login was blocked by repeated wrong passwords (someone may be guessing it). */
async function alertLoginBlocked(username: string, ip: string): Promise<void> {
  // The username comes from the request: show only safe characters so it cannot shape the message.
  const shown = username.replace(/[^a-z0-9._-]/g, '?').slice(0, 40);
  await deliverToAdmins({
    title: 'Kirish bloklandi',
    body: `Login "${shown}": ${LOGIN_FAILURE_LIMIT} marta noto'g'ri parol (IP ${ip.slice(0, 45)}). 15 daqiqaga bloklandi.`,
    action: 'login_blocked',
    entity: 'auth',
  }).catch((err: unknown) => {
    process.stderr.write(`[alert] ${err instanceof Error ? err.message : String(err)}\n`);
  });
}

authRouter.post('/login', async (req, res) => {
  const { username, password } = parse(loginSchema, req.body);
  const ip = req.ip ?? 'unknown';
  await assertNotThrottled(username, ip);
  const user = await User.findOne({ username }).select('+passwordHash');
  let valid = false;
  if (user && user.active) valid = await verifyPassword(password, user.passwordHash);
  else await burnPasswordCheck(password);
  if (!user || !valid) {
    const failures = await recordLoginFailure(username, ip);
    if (failures === LOGIN_FAILURE_LIMIT) await alertLoginBlocked(username, ip);
    throw new AppError('UNAUTHENTICATED', "Login yoki parol noto'g'ri").withKey('err.badLogin');
  }
  await clearLoginFailures(username);
  if (needsRehash(user.passwordHash)) user.passwordHash = await hashPassword(password);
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
  await consumeLimit(`tgstart:${req.ip ?? 'unknown'}`, TELEGRAM_START_LIMIT, TELEGRAM_WINDOW_MS);
  const device = `IP: ${req.ip ?? "noma'lum"}\nQurilma: ${(req.get('user-agent') ?? '').slice(0, 80) || "noma'lum"}`;
  ok(res, await startLogin(device));
});

const telegramPollSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/) });

authRouter.get('/telegram/poll', async (req, res) => {
  const { token } = parse(telegramPollSchema, req.query);
  await consumeLimit(`tgpoll:${req.ip ?? 'unknown'}`, TELEGRAM_POLL_LIMIT, TELEGRAM_WINDOW_MS);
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

// Fingerprint / face sign-in, mobile app only: the phone keeps a secret that its biometric check opens (services/biometric.ts).
function requireMobile(req: Request): void {
  if (req.get('x-client') !== 'mobile') throw new AppError('FORBIDDEN', 'Biometrik kirish faqat mobil ilovada').withKey('err.biometricMobileOnly');
}

authRouter.get('/biometric', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const row = await User.findById(user.id).lean();
  if (!row) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  ok(res, { ...(await biometricStatus(row)), devices: await deviceCount(user.id) });
});

const enrollSchema = z.object({ label: z.string().trim().max(80).default('') });

authRouter.post('/biometric/enroll', requireAuth, async (req, res) => {
  requireMobile(req);
  const user = currentUser(req);
  const row = await User.findById(user.id).lean();
  if (!row) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  if (!(await biometricStatus(row)).allowed) throw new AppError('FORBIDDEN', 'Biometrik kirishga admin ruxsat bermagan').withKey('err.biometricOff');
  const { label } = parse(enrollSchema, req.body ?? {});
  const deviceToken = await enrollDevice(user.id, label);
  await audit(user, 'update', 'user', { username: user.username, biometric: 'on' });
  ok(res, { deviceToken });
});

const revokeSchema = z.object({ deviceToken: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/).optional() });

authRouter.post('/biometric/revoke', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const { deviceToken } = parse(revokeSchema, req.body ?? {});
  const removed = await revokeDevices(user.id, deviceToken);
  await audit(user, 'update', 'user', { username: user.username, biometric: 'off' });
  ok(res, { removed });
});

const biometricLoginSchema = z.object({ deviceToken: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/) });

authRouter.post('/biometric/login', async (req, res) => {
  requireMobile(req);
  const { deviceToken } = parse(biometricLoginSchema, req.body);
  const ip = req.ip ?? 'unknown';
  // Throttled per address, not globally: one phone guessing secrets must not lock everybody else out.
  await assertNotThrottled(`bio:${ip}`, ip);
  const user = await userOfDevice(deviceToken);
  if (!user) {
    await recordLoginFailure(`bio:${ip}`, ip);
    throw new AppError('UNAUTHENTICATED', 'Biometrik kirish eskirgan: parol bilan kiring').withKey('err.biometricExpired');
  }
  user.lastLoginAt = new Date();
  await user.save();
  const token = issueSession(res, String(user._id), user.tokenVersion ?? 0);
  await audit({ id: String(user._id), username: user.username, fullName: user.fullName, role: user.role, brigade: null }, 'login', 'auth', { via: 'biometric' });
  ok(res, { user: await sessionUserDto(user), token });
});

authRouter.post('/logout', async (req, res) => {
  // The token is refused from now on, even if someone copied it before.
  await revokeCurrentSession(req);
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
  await consumeLimit(`pwchange:${session.id}`, PASSWORD_CHANGE_LIMIT, PASSWORD_WINDOW_MS);
  const user = await User.findById(session.id).select('+passwordHash');
  if (!user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new AppError('VALIDATION', "Joriy parol noto'g'ri").withKey('err.wrongPassword');
  }
  user.passwordHash = await hashPassword(body.newPassword);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs out every other device
  await user.save();
  await revokeDevices(session.id); // a new password also ends the fingerprint / face sign-in of every phone
  issueSession(res, String(user._id), user.tokenVersion);
  await audit(session, 'password_change', 'user', { userId: session.id });
  ok(res, {});
});
