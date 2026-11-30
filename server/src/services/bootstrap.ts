// First-run setup: the superadmin account and the default catalog from the original workbook.
import { config } from '../config.js';
import { LoginAttempt, User } from '../models/User.js';
import { Entry } from '../models/Entry.js';
import { Period, SettingsModel, ShiftAssignment } from '../models/Period.js';
import { Product, RawMaterial } from '../models/Catalog.js';
import { DEFAULT_PRODUCTS, DEFAULT_RAWS } from '../domain/defaults.js';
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

async function runBootstrap(): Promise<void> {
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
  if ((await RawMaterial.estimatedDocumentCount()) === 0) {
    await RawMaterial.insertMany(
      DEFAULT_RAWS.map((seed, index) => ({ ...seed, order: index + 1 })),
    );
  }
  if ((await Product.estimatedDocumentCount()) === 0) {
    await Product.insertMany(DEFAULT_PRODUCTS.map((seed, index) => ({ ...seed, order: index + 1 })));
  }
}
