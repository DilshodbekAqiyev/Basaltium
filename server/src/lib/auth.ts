import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { LoginAttempt, User } from '../models/User.js';
import type { BrigadeNumber, Role } from '../domain/types.js';
import { can, type Grants, type PermAction } from '../domain/permissionRegistry.js';
import { grantsForUser } from '../services/permissionStore.js';
import { isSandboxedBrigadier } from '../services/settings.js';
import { AppError } from './http.js';

/** Who did something (audit, notices): a session user without the permission grid. */
export interface Actor {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  brigade: BrigadeNumber | null;
}

export interface SessionUser extends Actor {
  /** What the person may do: their role's grid plus their own overrides (domain/permissionRegistry.ts). */
  perms: Grants;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

const BCRYPT_ROUNDS = 12;

export const hashPassword = (password: string): Promise<string> => bcrypt.hash(password, BCRYPT_ROUNDS);
export const verifyPassword = (password: string, hash: string): Promise<boolean> => bcrypt.compare(password, hash);
/** A hash made with fewer rounds than today's is renewed at the next successful sign-in. */
export const needsRehash = (hash: string): boolean => bcrypt.getRounds(hash) < BCRYPT_ROUNDS;

/** `tv` (token version) is compared with User.tokenVersion: bumping it revokes every older session. */
export function signSession(userId: string, tokenVersion: number): string {
  return jwt.sign({ sub: userId, tv: tokenVersion }, config.jwtSecret, {
    expiresIn: `${config.jwtTtlHours}h`,
    algorithm: 'HS256',
    jwtid: randomUUID(),
  });
}

/** Sets the session cookie and returns the token, so the mobile app (which keeps it in secure storage) can be handed it too. */
export function issueSession(res: Response, userId: string, tokenVersion: number): string {
  const token = signSession(userId, tokenVersion);
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: config.jwtTtlHours * 3_600_000,
  });
  return token;
}

export function clearSession(res: Response): void {
  res.clearCookie(config.cookieName, { httpOnly: true, secure: config.isProduction, sameSite: 'strict', path: '/' });
}

/** The session token: the browser's cookie, or `Authorization: Bearer` from the mobile app. */
function sessionToken(req: Request): unknown {
  const cookie: unknown = req.cookies?.[config.cookieName];
  if (typeof cookie === 'string' && cookie) return cookie;
  const header = req.get('authorization');
  return header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

interface ReadSession {
  userId: string;
  tokenVersion: number;
  /** Unique id of this token; tokens made before it existed have none. */
  jti: string | null;
  expiresAt: Date | null;
}

function readSession(req: Request): ReadSession | null {
  const token = sessionToken(req);
  if (typeof token !== 'string' || !token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string') return null;
    return {
      userId: payload.sub,
      tokenVersion: typeof payload.tv === 'number' ? payload.tv : -1,
      jti: typeof payload.jti === 'string' ? payload.jti : null,
      expiresAt: typeof payload.exp === 'number' ? new Date(payload.exp * 1000) : null,
    };
  } catch {
    return null;
  }
}

// A signed-out token is remembered until it would have expired anyway (same TTL collection as the login throttle).
const revokedKey = (jti: string): string => `rv:${jti}`;

/** Ends the session of this request for good: its token is refused from now on, though it has not expired yet. */
export async function revokeCurrentSession(req: Request): Promise<void> {
  const session = readSession(req);
  if (!session?.jti || !session.expiresAt) return;
  const key = revokedKey(session.jti);
  await LoginAttempt.updateOne({ key }, { $setOnInsert: { key, count: 1, expiresAt: session.expiresAt } }, { upsert: true });
}

/**
 * Loads the user on every request so deactivation, role changes and password resets
 * (token version bump) take effect immediately.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const session = readSession(req);
  if (!session) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  if (session.jti && (await LoginAttempt.exists({ key: revokedKey(session.jti) }))) {
    throw new AppError('UNAUTHENTICATED', 'Sessiya tugagan, qayta kiring').withKey('err.sessionExpired');
  }
  const user = await User.findById(session.userId).lean();
  if (!user || !user.active || (user.tokenVersion ?? 0) !== session.tokenVersion) {
    throw new AppError('UNAUTHENTICATED', 'Sessiya tugagan, qayta kiring').withKey('err.sessionExpired');
  }
  req.user = {
    id: String(user._id),
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    brigade: (user.brigade ?? null) as BrigadeNumber | null,
    perms: await grantsForUser(user),
  };
  next();
}

/** Common data (monthly report, export, dashboard, periods, warehouse) is closed to hidden added brigades. */
export async function denySandboxedBrigadier(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (req.user && (await isSandboxedBrigadier(req.user))) {
    throw new AppError('FORBIDDEN', "Brigadangiz umumiy hisobotlarda ko'rsatilmagan").withKey('err.brigadeHidden');
  }
  next();
}

const ACTION_OF_METHOD: Record<string, PermAction> = { GET: 'read', HEAD: 'read', POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' };

function assertCan(req: Request, key: string, action: PermAction): void {
  if (!req.user || !can(req.user, key, action)) throw new AppError('FORBIDDEN', "Bu amal uchun ruxsatingiz yo'q").withKey('err.noPermission');
}

/**
 * Route guard: the person must hold `key`. With no `action` it is the one the HTTP method means
 * (GET read, POST create, PUT/PATCH update, DELETE delete).
 */
export function requirePerm(key: string, action?: PermAction) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    assertCan(req, key, action ?? ACTION_OF_METHOD[req.method] ?? 'read');
    next();
  };
}

/** Guards reads only (GET needs `read`); writes pass on to the route, which checks the exact action itself. */
export function readGuard(key: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (ACTION_OF_METHOD[req.method] === 'read') assertCan(req, key, 'read');
    next();
  };
}

export function currentUser(req: Request): SessionUser {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  return req.user;
}

// Login throttle stored in MongoDB (shared by all serverless instances, expired by a TTL index):
// 10 failures per username and 30 per IP within 15 minutes.
const WINDOW_MS = 15 * 60_000;
const LIMITS = { user: 10, ip: 30 } as const;
/** Failures of one username after which it is blocked (and the administrators are told). */
export const LOGIN_FAILURE_LIMIT = LIMITS.user;

const throttleKeys = (username: string, ip: string): { key: string; limit: number }[] => [
  { key: `u:${username}`, limit: LIMITS.user },
  { key: `ip:${ip}`, limit: LIMITS.ip },
];

export async function assertNotThrottled(username: string, ip: string): Promise<void> {
  const keys = throttleKeys(username, ip);
  const rows = await LoginAttempt.find({ key: { $in: keys.map((k) => k.key) }, expiresAt: { $gt: new Date() } }).lean();
  const blocked = keys.some(({ key, limit }) => (rows.find((r) => r.key === key)?.count ?? 0) >= limit);
  if (blocked) throw new AppError('RATE_LIMITED', "Juda ko'p urinish. 15 daqiqadan so'ng qayta urinib ko'ring").withKey('err.rateLimited');
}

/** Counts one failed sign-in; returns how many the username has now in the window. */
export async function recordLoginFailure(username: string, ip: string): Promise<number> {
  const now = new Date();
  await Promise.all(
    throttleKeys(username, ip).map(({ key }) =>
      LoginAttempt.updateOne(
        { key, expiresAt: { $gt: now } },
        { $inc: { count: 1 }, $setOnInsert: { key, expiresAt: new Date(now.getTime() + WINDOW_MS) } },
        { upsert: true },
      ).catch(() => LoginAttempt.updateOne({ key }, { $inc: { count: 1 } })),
    ),
  );
  const row = await LoginAttempt.findOne({ key: `u:${username}`, expiresAt: { $gt: now } }).lean();
  return row?.count ?? 0;
}

export async function clearLoginFailures(username: string): Promise<void> {
  await LoginAttempt.deleteOne({ key: `u:${username}` });
}

/** Same cost whether or not the user exists, so response time does not reveal valid logins. */
const DUMMY_HASH = '$2b$12$jWz/LTD49frgwgghUnvf1OoAq6auVGPXZ.5W3UdFsYk5Spg7Duvoa';
export async function burnPasswordCheck(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_HASH);
}
