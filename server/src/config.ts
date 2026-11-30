// Runtime configuration, read once from environment variables.
// Secrets (JWT_SECRET, MONGODB_URI, SUPERADMIN_PASSWORD) never have defaults in production.

const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

function required(name: string, devFallback?: string): string {
  const value = process.env[name];
  if (value && value.trim()) return value.trim();
  if (!isProduction && devFallback !== undefined) return devFallback;
  throw new Error(`Muhit o'zgaruvchisi topilmadi: ${name}`);
}

export const config = {
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  get mongoUri(): string {
    return required('MONGODB_URI');
  },
  get jwtSecret(): string {
    return required('JWT_SECRET', 'dev-only-secret-change-me');
  },
  jwtTtlHours: Number(process.env.JWT_TTL_HOURS ?? 12),
  cookieName: 'basaltium_session',
  /** Factory local time zone: shifts (08:00-20:00, 20:00-08:00) are computed in it. */
  timeZone: process.env.APP_TIME_ZONE ?? 'Asia/Tashkent',
  superadmin: {
    username: process.env.SUPERADMIN_USERNAME ?? 'admin',
    get password(): string | undefined {
      return process.env.SUPERADMIN_PASSWORD;
    },
  },
};
