// Runtime configuration, read once from environment variables.
// Secrets (JWT_SECRET, MONGODB_URI, SUPERADMIN_PASSWORD) never have defaults in production.

// Insecure development fallbacks are allowed only when NODE_ENV says so explicitly
// (`npm run dev` and tests set it); any other environment is treated as production.
const isDevelopment = ['development', 'test'].includes(process.env.NODE_ENV ?? '') && !process.env.VERCEL;
const isProduction = !isDevelopment;
const MIN_SECRET_LENGTH = 32;

function required(name: string, devFallback?: string): string {
  const value = process.env[name];
  if (value && value.trim()) return value.trim();
  if (isDevelopment && devFallback !== undefined) return devFallback;
  throw new Error(`Muhit o'zgaruvchisi topilmadi: ${name}`);
}

function secret(name: string, devFallback: string): string {
  const value = required(name, devFallback);
  if (isProduction && value.length < MIN_SECRET_LENGTH) {
    throw new Error(`${name} kamida ${MIN_SECRET_LENGTH} belgidan iborat bo'lishi kerak`);
  }
  return value;
}

export const config = {
  isProduction,
  isDevelopment,
  port: Number(process.env.PORT ?? 4000),
  get mongoUri(): string {
    return required('MONGODB_URI');
  },
  get jwtSecret(): string {
    return secret('JWT_SECRET', 'dev-only-secret-change-me');
  },
  jwtTtlHours: Number(process.env.JWT_TTL_HOURS ?? 12),
  /** Calls per minute one address may make to the API on one server instance (a whole factory can share one address). */
  apiRatePerMinute: Number(process.env.API_RATE_PER_MINUTE ?? 1500),
  cookieName: 'basaltium_session',
  /** Factory local time zone: shifts (08:00-20:00, 20:00-08:00) are computed in it. */
  timeZone: process.env.APP_TIME_ZONE ?? 'Asia/Tashkent',
  superadmin: {
    username: process.env.SUPERADMIN_USERNAME ?? 'admin',
    get password(): string | undefined {
      return process.env.SUPERADMIN_PASSWORD;
    },
  },
  /** Telegram bot (optional): without a token the bot features stay off and everything else works as before. */
  telegram: {
    get botToken(): string | undefined {
      return process.env.TELEGRAM_BOT_TOKEN?.trim() || undefined;
    },
    /** Looked up from Telegram when not set. */
    get botUsername(): string | undefined {
      return process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || undefined;
    },
  },
  /** Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; without it the reminder endpoint stays closed. */
  get cronSecret(): string | undefined {
    return process.env.CRON_SECRET?.trim() || undefined;
  },
  /** Encrypts the daily database backup sent over Telegram; without it no backup is made. Keep a copy outside Vercel: the backup is useless without it. */
  get backupPassword(): string | undefined {
    const value = process.env.BACKUP_PASSWORD?.trim();
    return value && value.length >= 16 ? value : undefined;
  },
  /** Public address of the web app, used in links inside bot messages. */
  get appUrl(): string {
    const explicit = process.env.APP_URL?.trim();
    if (explicit) return explicit.replace(/\/+$/, '');
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
    return vercel ? `https://${vercel}` : '';
  },
};
