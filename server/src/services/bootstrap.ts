// First-run setup: the superadmin account and the default catalog from the original workbook.
import { config } from '../config.js';
import { LoginAttempt, User } from '../models/User.js';
import { Types } from 'mongoose';
import { Entry } from '../models/Entry.js';
import { Counter, Sale } from '../models/Sale.js';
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

/** Vercel names the running deployment; locally there is none, so the setup then runs on every start. */
const CURRENT_DEPLOY_ID = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID;
const DEPLOY_MARKER_PREFIX = 'bootstrap:';

/**
 * The unmemoized setup; exported so tests can race two runs like two cold-start instances do.
 * The setup only changes the database, so once one instance finished it for a deployment, the later cold starts of that
 * deployment skip it (a marker records it): they would otherwise repeat dozens of round trips before their first answer.
 */
export async function runBootstrap({ deployId = CURRENT_DEPLOY_ID }: { deployId?: string } = {}): Promise<void> {
  const marker = deployId ? `${DEPLOY_MARKER_PREFIX}${deployId}` : null;
  if (marker && (await Counter.exists({ _id: marker }))) return;
  let clean = true;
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
    clean = false;
    process.stderr.write(`[bootstrap] catalog dedupe/index failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  }
  await seedDefaultCatalog();
  try {
    await detachMirroredSales();
  } catch (err) {
    clean = false;
    process.stderr.write(`[bootstrap] sales detach failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  }
  // A step that failed is retried by the next cold start, so only a clean run is recorded.
  if (marker && clean) {
    await Counter.updateOne({ _id: marker }, { $setOnInsert: { seq: 1 } }, { upsert: true });
    await Counter.deleteMany({ _id: { $regex: `^${DEPLOY_MARKER_PREFIX}`, $ne: marker } });
  }
}

const SALES_DETACH_MARKER = 'migration:sales-detached';

/**
 * One-time cleanup. Sales were first mirrored into the report's `product_sale` entries (and a hand-typed quantity was
 * adopted as a sale of its own). Sales now live apart from the monthly report: every (day, grade) that has a sale gets
 * back its hand-typed quantity (the adopted one, or none) and the adopted sales are dropped.
 */
export async function detachMirroredSales(): Promise<void> {
  const before = await Counter.findOneAndUpdate({ _id: SALES_DETACH_MARKER }, { $setOnInsert: { seq: 1 } }, { upsert: true, returnDocument: 'before' }).lean();
  if (before) return;
  const sales = await Sale.find().lean();
  const restored = new Map<string, { date: string; item: Types.ObjectId; year: number; month: number; qty: number; by: Types.ObjectId }>();
  for (const sale of sales) {
    for (const line of sale.lines) {
      const key = `${sale.date}|${String(line.product)}`;
      const entry = restored.get(key) ?? { date: sale.date, item: line.product, year: sale.year, month: sale.month, qty: 0, by: sale.createdBy };
      if (sale.adopted && sale.status === 'active') entry.qty += line.packs;
      restored.set(key, entry);
    }
  }
  const ops = [...restored.values()].map(({ date, item, year, month, qty, by }) => {
    const filter = { date, shift: null, brigade: null, kind: 'product_sale' as const, item };
    return qty > 0
      ? { updateOne: { filter, update: { $set: { qty, year, month, updatedBy: by }, $setOnInsert: { createdBy: by } }, upsert: true } }
      : { deleteOne: { filter } };
  });
  if (ops.length) await Entry.bulkWrite(ops);
  await Sale.deleteMany({ adopted: true });
}
