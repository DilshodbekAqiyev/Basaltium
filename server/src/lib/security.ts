// Request-level defences of the API: response headers, cross-site request checks and rate limits.
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { LoginAttempt } from '../models/User.js';
import { AppError } from './http.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const HSTS_SECONDS = 63_072_000; // two years

/** Headers on every API answer. The page itself gets its own (stricter) set from vercel.json. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  // Browsers must never fall back to plain http for this host.
  if (config.isProduction) res.setHeader('Strict-Transport-Security', `max-age=${HSTS_SECONDS}; includeSubDomains; preload`);
  next();
}

function isSameOrigin(origin: string, host: string | undefined): boolean {
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Cross-site request forgery defence on top of the SameSite=Strict cookie: a state-changing call must come from this site
 * (Origin / Sec-Fetch-Site, which a browser sets and a page cannot forge) and must declare JSON (HTML forms cannot).
 * The phone and the server-to-server callers send no Origin and are not affected.
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING.has(req.method)) return next();
  const site = req.headers['sec-fetch-site'];
  if (site === 'cross-site' || site === 'same-site') throw new AppError('FORBIDDEN', "Boshqa saytdan so'rov taqiqlangan").withKey('err.crossSite');
  const origin = req.get('origin');
  if (origin !== undefined && !isSameOrigin(origin, req.get('host'))) throw new AppError('FORBIDDEN', "Boshqa saytdan so'rov taqiqlangan").withKey('err.crossSite');
  const hasBody = Boolean(req.headers['transfer-encoding']) || Number(req.headers['content-length'] ?? 0) > 0;
  if (hasBody && !req.is('application/json')) throw new AppError('VALIDATION', "So'rov JSON formatida bo'lishi kerak").withKey('err.jsonOnly');
  next();
}

function tooMany(): AppError {
  return new AppError('RATE_LIMITED', "So'rovlar juda ko'p. Birozdan so'ng qayta urinib ko'ring").withKey('err.tooMany');
}

/**
 * A flood damper for the whole API: at most `limit` calls per address and window on one server instance.
 * (Serverless instances do not share memory, so the counters below in MongoDB guard the sensitive routes exactly.)
 */
export function ipRateLimit(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (hits.size > 5_000) for (const [key, hit] of hits) if (hit.resetAt <= now) hits.delete(key);
    const key = req.ip ?? 'unknown';
    const current = hits.get(key);
    if (!current || current.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    current.count += 1;
    if (current.count > limit) {
      res.setHeader('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)));
      throw tooMany();
    }
    next();
  };
}

/** Counts one use of `key` in the current window, shared by all server instances; throws once `limit` is passed. */
export async function consumeLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const bucket = Math.floor(Date.now() / windowMs);
  const filter = { key: `rl:${key}:${bucket}` };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) } };
  const options = { upsert: true, returnDocument: 'after' as const };
  let row;
  try {
    row = await LoginAttempt.findOneAndUpdate(filter, update, options).lean();
  } catch (error) {
    // Two first calls raced to create the counter: the second one just adds to it.
    if ((error as { code?: number }).code !== 11000) throw error;
    row = await LoginAttempt.findOneAndUpdate(filter, update, options).lean();
  }
  if ((row?.count ?? 0) > limit) throw tooMany();
}
