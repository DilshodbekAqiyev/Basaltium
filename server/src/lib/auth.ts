import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { User } from '../models/User.js';
import type { BrigadeNumber, Role } from '../domain/types.js';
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

export function issueSession(res: Response, userId: string): void {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: `${config.jwtTtlHours}h` });
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: config.jwtTtlHours * 3_600_000,
  });
}

export function clearSession(res: Response): void {
  res.clearCookie(config.cookieName, { httpOnly: true, secure: config.isProduction, sameSite: 'lax', path: '/' });
}

function readUserId(req: Request): string | null {
  const token: unknown = req.cookies?.[config.cookieName];
  if (typeof token !== 'string' || !token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Loads the user on every request so deactivation or role changes take effect immediately. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const userId = readUserId(req);
  if (!userId) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring');
  const user = await User.findById(userId).lean();
  if (!user || !user.active) throw new AppError('UNAUTHENTICATED', 'Sessiya tugagan, qayta kiring');
  req.user = {
    id: String(user._id),
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    brigade: (user.brigade ?? null) as BrigadeNumber | null,
  };
  next();
}

export function requireSuperadmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'superadmin') throw new AppError('FORBIDDEN', "Bu amal faqat superadmin uchun");
  next();
}

export function currentUser(req: Request): SessionUser {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Tizimga kiring');
  return req.user;
}

/** Small in-memory login throttle (per instance): 10 failed attempts per 15 minutes per key. */
const failures = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

export function assertNotThrottled(key: string): void {
  const entry = failures.get(key);
  if (entry && entry.resetAt > Date.now() && entry.count >= MAX_FAILURES) {
    throw new AppError('RATE_LIMITED', "Juda ko'p urinish. 15 daqiqadan so'ng qayta urinib ko'ring");
  }
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
}

export function clearLoginFailures(key: string): void {
  failures.delete(key);
}
