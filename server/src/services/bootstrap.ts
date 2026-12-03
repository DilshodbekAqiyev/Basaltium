// First-run setup: the superadmin account and the default catalog from the original workbook.
import { config } from '../config.js';
import { LoginAttempt, User } from '../models/User.js';
import { Entry } from '../models/Entry.js';
import { Period, SettingsModel, ShiftAssignment } from '../models/Period.js';
import { dedupeCatalog, ensureCatalogIndexes, renameTechWaste, seedDefaultCatalog } from './catalogSeed.js';
import { hashPassword } from '../lib/auth.js';

const DEV_SUPERADMIN_PASSWORD = 'admin12345';
const MIN_PRODUCTION_PASSWORD = 10;

let bootstrapped: Promise<void> | null = null;

export function ensureBootstrap(): Promise<void> {
  bootstrapped ??= runBootstrap().catch((err) => {
    bootstrapped = null;
    throw err;
  });
  return bootstrapped;
}

/** The unmemoized setup; exported so tests can race two runs like two cold-start instances do. */
export async function runBootstrap(): Promise<void> {
  // Build unique/TTL indexes before the first writes so concurrent upserts cannot race them.
  await Promise.all([User.init(), LoginAttempt.init(), Entry.init(), Period.init(), ShiftAssignment.init(), SettingsModel.init()]);
  if (!(await User.exists({ role: 'superadmin' }))) {
    const password = config.superadmin.password ?? (config.isDevelopment ? DEV_SUPERADMIN_PASSWORD : undefined);
    if (!password) {
      throw new Error('SUPERADMIN_PASSWORD muhit o‘zgaruvchisi o‘rnatilmagan: birinchi superadmin yaratilmadi');
    }
    if (config.isProduction && password.length < MIN_PRODUCTION_PASSWORD) {
      throw new Error(`SUPERADMIN_PASSWORD kamida ${MIN_PRODUCTION_PASSWORD} belgidan iborat bo‘lishi kerak`);
    }
    await User.updateOne(
      { username: config.superadmin.username },
      {
        $setOnInsert: {
          username: config.superadmin.username,
          fullName: 'Superadmin',
          role: 'superadmin',
          brigade: null,
          active: true,
          passwordHash: await hashPassword(password),
        },
      },
      { upsert: true },
    );
  }
  // Earlier deployments could seed the catalog twice from racing cold starts: clean that up
  // first, then build the natural-key indexes that make every later seed or create race-free.
  // A failure here must not turn every request into a 500: product creation already treats a
  // duplicate as "use the existing one", and the next cold start retries the cleanup.
  try {
    await dedupeCatalog();
    await ensureCatalogIndexes();
    await renameTechWaste();
  } catch (err) {
    process.stderr.write(`[bootstrap] catalog dedupe/index failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  }
  await seedDefaultCatalog();
}
