// Race-free default catalog: legacy duplicate cleanup, natural-key indexes and idempotent seeding.
// Serverless cold starts run this concurrently in several instances, so every step must be safe
// to repeat and to interleave with another instance doing the same thing.
import type { Model, Types } from 'mongoose';
import { Entry } from '../models/Entry.js';
import { Period } from '../models/Period.js';
import { LEGACY_PRODUCT_INDEX, PRODUCT_NATURAL_KEY, Product, RAW_NATURAL_KEY, RawMaterial } from '../models/Catalog.js';
import { DEFAULT_PRODUCTS, DEFAULT_RAWS, LEGACY_TECH_WASTE_NAME, TECH_WASTE_NAME } from '../domain/defaults.js';

// The catalog models differ in shape; this module only touches the natural key, `active` and `_id`.
type AnyModel = Model<Record<string, unknown>>;

interface CatalogKind {
  model: AnyModel;
  key: readonly string[];
  /** Period map whose keys are item ids carrying an explicit opening balance. */
  openingField: 'rawOpening' | 'productOpening';
}

const KINDS: readonly CatalogKind[] = [
  { model: RawMaterial as unknown as AnyModel, key: RAW_NATURAL_KEY, openingField: 'rawOpening' },
  { model: Product as unknown as AnyModel, key: PRODUCT_NATURAL_KEY, openingField: 'productOpening' },
];

export interface DedupeResult {
  deleted: number;
  deactivated: number;
}

/**
 * Collapses active duplicates (same natural key) into one keeper: the oldest referenced copy, else
 * the oldest. The others' references are merged into it; a copy left without references is
 * deleted, one still referenced (colliding entries) is deactivated.
 */
export async function dedupeCatalog(): Promise<DedupeResult> {
  const results = await Promise.all(KINDS.map(dedupeKind));
  return results.reduce((acc, r) => ({ deleted: acc.deleted + r.deleted, deactivated: acc.deactivated + r.deactivated }), {
    deleted: 0,
    deactivated: 0,
  });
}

async function dedupeKind(kind: CatalogKind): Promise<DedupeResult> {
  const groupId = Object.fromEntries(kind.key.map((field) => [field, `$${field}`]));
  const groups = await kind.model.aggregate<{ ids: Types.ObjectId[] }>([
    { $match: { active: true } },
    // ObjectIds grow with creation time, so the first id after sorting is the oldest document.
    { $sort: { _id: 1 } },
    { $group: { _id: groupId, ids: { $push: '$_id' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]);
  let deleted = 0;
  let deactivated = 0;
  for (const { ids } of groups) {
    const counts = await Promise.all(ids.map((id) => referenceCount(id, kind.openingField)));
    // Keep the copy history already points at (oldest such), so merging moves as little as possible.
    const keeperIndex = Math.max(0, counts.findIndex((c) => c > 0));
    const keeper = ids[keeperIndex];
    for (const [index, id] of ids.entries()) {
      if (index === keeperIndex) continue;
      if (counts[index] > 0) await mergeReferences(id, keeper, kind.openingField);
      // Re-checked right before removal: an instance still on old code may have written an entry meanwhile.
      const remaining = await referenceCount(id, kind.openingField);
      if (remaining === 0) {
        await kind.model.deleteOne({ _id: id });
        deleted += 1;
        continue;
      }
      // Entries that collide with the keeper's own (same slot) stay here, so the copy is only hidden.
      await kind.model.updateOne({ _id: id }, { $set: { active: false } });
      deactivated += 1;
      const doc = await kind.model.findById(id, { name: 1 }).lean();
      process.stderr.write(
        `[bootstrap] duplicate ${kind.model.modelName} ${String(id)} "${String(doc?.name ?? '')}" deactivated: ${remaining} reference(s) left, kept ${String(keeper)}\n`,
      );
    }
  }
  return { deleted, deactivated };
}

/**
 * Re-points a duplicate's entries and opening balances to the keeper. Every write is guarded by
 * its filter, so a concurrent instance doing the same work simply finds nothing left to move.
 */
async function mergeReferences(from: Types.ObjectId, to: Types.ObjectId, openingField: CatalogKind['openingField']): Promise<void> {
  const entries = await Entry.find({ item: from }, { _id: 1 }).lean();
  for (const entry of entries) {
    try {
      await Entry.updateOne({ _id: entry._id, item: from }, { $set: { item: to } });
    } catch (err) {
      // The keeper already has an entry for this slot: leave this one on the duplicate.
      if (!isOnlyDuplicateKeyError(err)) throw err;
    }
  }
  const fromKey = `${openingField}.${String(from)}`;
  const toKey = `${openingField}.${String(to)}`;
  // An opening the keeper already has wins; the duplicate keeps its own and stays referenced.
  await Period.updateMany({ [fromKey]: { $exists: true }, [toKey]: { $exists: false } }, { $rename: { [fromKey]: toKey } });
}

async function referenceCount(id: Types.ObjectId, openingField: CatalogKind['openingField']): Promise<number> {
  const [entries, periods] = await Promise.all([
    Entry.countDocuments({ item: id }),
    Period.countDocuments({ [`${openingField}.${String(id)}`]: { $exists: true } }),
  ]);
  return entries + periods;
}

/**
 * Renames the chemical section's technical waste line in an existing catalog. Idempotent: once renamed there is
 * nothing left to match, and a clash with an already-named line (unique index) leaves both untouched.
 */
export async function renameTechWaste(): Promise<void> {
  try {
    await RawMaterial.updateOne({ section: 'chemical', name: LEGACY_TECH_WASTE_NAME, active: true }, { $set: { name: TECH_WASTE_NAME } });
    // Catalogs created before daily placement existed: the daily sheets write this line under the products.
    await RawMaterial.updateOne({ section: 'chemical', name: TECH_WASTE_NAME, active: true, dailySection: { $exists: false } }, { $set: { dailySection: 'product' } });
  } catch (err) {
    if (!isOnlyDuplicateKeyError(err)) throw err;
  }
}

/** Builds the natural-key unique indexes; must run after `dedupeCatalog` or the build fails. */
export async function ensureCatalogIndexes(): Promise<void> {
  try {
    await Product.collection.dropIndex(LEGACY_PRODUCT_INDEX);
  } catch (err) {
    // 27 IndexNotFound / 26 NamespaceNotFound: nothing to drop (fresh database or already dropped).
    const code = (err as { code?: number }).code;
    if (code !== 27 && code !== 26) throw err;
  }
  await Promise.all([RawMaterial.createIndexes(), Product.createIndexes()]);
}

/**
 * Inserts the default catalog into an empty collection. Each seed is an upsert on its natural
 * key, so an instance racing another one either matches the other's document or hits the unique
 * index (E11000), which is ignored: the document it wanted already exists.
 */
export async function seedDefaultCatalog(): Promise<void> {
  await Promise.all([
    seedKind(RawMaterial as unknown as AnyModel, RAW_NATURAL_KEY, DEFAULT_RAWS.map((s) => ({ ...s, name: s.name.trim() }))),
    seedKind(Product as unknown as AnyModel, PRODUCT_NATURAL_KEY, DEFAULT_PRODUCTS),
  ]);
}

async function seedKind(model: AnyModel, key: readonly string[], seeds: readonly object[]): Promise<void> {
  // Seeding only an empty collection keeps renamed or deleted defaults from coming back.
  if ((await model.countDocuments({})) > 0) return;
  const ops = seeds.map((seed, index) => {
    const doc = { ...seed, order: index + 1, active: true } as Record<string, unknown>;
    const filter = { ...Object.fromEntries(key.map((field) => [field, doc[field]])), active: true };
    return { updateOne: { filter, update: { $setOnInsert: doc }, upsert: true } };
  });
  try {
    await model.bulkWrite(ops, { ordered: false });
  } catch (err) {
    if (!isOnlyDuplicateKeyError(err)) throw err;
  }
}

/** True for E11000 alone, or a bulk write whose every failure is E11000. */
export function isOnlyDuplicateKeyError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code, writeErrors } = err as { code?: number; writeErrors?: { code?: number }[] | { code?: number } };
  if (writeErrors !== undefined) {
    const list = Array.isArray(writeErrors) ? writeErrors : [writeErrors];
    return list.length > 0 && list.every((e) => e.code === 11000);
  }
  return code === 11000;
}
