import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { LoginAttempt, User } from '../models/User.js';
import type { BrigadeNumber, Role } from '../domain/types.js';
import { isSandboxedBrigadier } from '../services/settings.js';
import { AppError } from './http.js';

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  brigade: BrigadeNumber | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

const BCRYPT_ROUNDS = 10;

export const hashPassword = (password: string): Promise<string> => bcrypt.hash(password, BCRYPT_ROUNDS);
export const verifyPassword = (password: string, hash: string): Promise<boolean> => bcrypt.compare(password, hash);

/** `tv` (token version) is compared with User.tokenVersion: bumping it revokes every older session. */
export function signSession(userId: string, tokenVersion: number): string {
  return jwt.sign({ sub: userId, tv: tokenVersion }, config.jwtSecret, {
    expiresIn: `${config.jwtTtlHours}h`,
    algorithm: 'HS256',
  });
}

/** Sets the session cookie and returns the token, so the mobile app (which keeps it in secure storage) can be handed it too. */
export function issueSession(res: Response, userId: string, tokenVersion: number): string {
  const token = signSession(userId, tokenVersion);
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: config.jwtTtlHours * 3_600_000,
  });
  return token;
}

export function clearSession(res: Response): void {
  res.clearCookie(config.cookieName, { httpOnly: true, secure: config.isProduction, sameSite: 'lax', path: '/' });
}

/** The session token: the browser's cookie, or `Authorization: Bearer` from the mobile app. */
function sessionToken(req: Request): unknown {
  const cookie: unknown = req.cookies?.[config.cookieName];
  if (typeof cookie === 'string' && cookie) return cookie;
  const header = req.get('authorization');
  return header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

function readSession(req: Request): { userId: string; tokenVersion: number } | null {
  const token = sessionToken(req);
  if (typeof token !== 'string' || !token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string') return null;
    return { userId: payload.sub, tokenVersion: typeof payload.tv === 'number' ? payload.tv : -1 };
  } catch {
    return null;
  }
}

/**
 * Loads the user on every request so deactivation, role changes and password resets
 * (token version bump) take effect immediately.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const session = readSession(req);
  if (!session) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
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

export function requireSuperadmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'superadmin') throw new AppError('FORBIDDEN', "Bu amal faqat superadmin uchun").withKey('err.superadminOnly');
  next();
}

/** Route guard for the listed roles. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) throw new AppError('FORBIDDEN', "Bu amal uchun ruxsatingiz yo'q").withKey('err.noPermission');
    next();
  };
}

/**
 * The general director reads statistics only (GET): the dashboard, the monthly report with its sheets and exports,
 * the shift reports (daily sheets), and the reference data (catalog, settings, period lock state) they are built from.
 * No warehouse, schedule or user data.
 */
const CEO_READABLE =
  /^\/(dashboard|spares|settings|catalog|attendance(\/(sheet|export))?|shift\/current|periods\/\d+\/\d+|shift-reports(\/(list|sheet(\/export)?))?|reports\/\d+\/\d+(\/(export|brigade-raw|brigade-product)(\/export)?)?)\/?$/;

/** The HR head only reads the attendance sheets (plus the settings and clock the app shell loads). */
const HR_READABLE = /^\/(settings|shift\/current|attendance(\/(sheet|export))?)\/?$/;

/** The sales department reads the finished-goods stock (plus the settings and clock the app shell loads) ... */
const SALES_READABLE = /^\/(settings|shift\/current|warehouse\/stock)\/?$/;
/** ... works the sales routes (the per-request permission is checked there) and may add a missing grade to the catalog. */
const SALES_ROUTES = /^\/sales(\/|$)/;
const CATALOG_PRODUCT_CREATE = /^\/catalog\/products\/?$/;

/** The owner of the internal warehouse works the spare-parts routes (the per-request permission is checked there) and nothing else. */
const SPARES_ROUTES = /^\/spares(\/|$)/;
const SPARES_READABLE = /^\/(settings|shift\/current)\/?$/;

/** Linking the own Telegram chat is open to everyone, read-only roles included (it changes nothing but the person's own login). */
const OWN_TELEGRAM = /^\/telegram\/(status|link)\/?$/;

export function restrictReadOnlyRoles(req: Request, _res: Response, next: NextFunction): void {
  const role = req.user?.role;
  if (OWN_TELEGRAM.test(req.path)) return next();
  if (role === 'ceo' && !(req.method === 'GET' && CEO_READABLE.test(req.path))) {
    throw new AppError('FORBIDDEN', "Bosh direktor faqat statistikani ko'ra oladi").withKey('err.ceoReadOnly');
  }
  if (role === 'hr' && !(req.method === 'GET' && HR_READABLE.test(req.path))) {
    throw new AppError('FORBIDDEN', "Kadrlar bo'limi faqat tabelni ko'ra oladi").withKey('err.hrReadOnly');
  }
  const salesAllowed =
    SALES_ROUTES.test(req.path) ||
    (req.method === 'GET' && SALES_READABLE.test(req.path)) ||
    (req.method === 'POST' && CATALOG_PRODUCT_CREATE.test(req.path));
  if (role === 'sales' && !salesAllowed) {
    throw new AppError('FORBIDDEN', "Sotuv bo'limi faqat sotuv va tayyor mahsulot qoldig'ini ishlata oladi").withKey('err.salesOnly');
  }
  if (role === 'spares' && !(SPARES_ROUTES.test(req.path) || (req.method === 'GET' && SPARES_READABLE.test(req.path)))) {
    throw new AppError('FORBIDDEN', "Ichki ombor egasi faqat ichki omborni ishlata oladi").withKey('err.sparesOnly');
  }
  next();
}

/** Schedule changes: the superadmin and the production director. */
export const requireScheduleEditor = requireRole('superadmin', 'director');

export function currentUser(req: Request): SessionUser {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring').withKey('err.signIn');
  return req.user;
}

// Login throttle stored in MongoDB (shared by all serverless instances, expired by a TTL index):
// 10 failures per username and 30 per IP within 15 minutes.
const WINDOW_MS = 15 * 60_000;
const LIMITS = { user: 10, ip: 30 } as const;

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

export async function recordLoginFailure(username: string, ip: string): Promise<void> {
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
}

export async function clearLoginFailures(username: string): Promise<void> {
  await LoginAttempt.deleteOne({ key: `u:${username}` });
}

/** Same cost whether or not the user exists, so response time does not reveal valid logins. */
const DUMMY_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.9C5Q5ZbqMWvTn6x7lSmK8ZbCV1aO';
export async function burnPasswordCheck(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_HASH);
}
