import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Model } from 'mongoose';
import { PRODUCT_NATURAL_KEY, Product, RawMaterial } from '../models/Catalog.js';
import { Entry } from '../models/Entry.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { can } from '../domain/permissionRegistry.js';
import { DAILY_SECTIONS, MAX_ALLOCATION_COLUMNS, NORM_DISPLAYS, PRODUCT_SECTIONS, RAW_SECTIONS } from '../domain/types.js';
import { isSandboxedBrigadier } from '../services/settings.js';
import { listProducts, listRaws, productToDto, rawToDto } from '../services/catalog.js';
import { audit } from '../services/audit.js';
import { isOnlyDuplicateKeyError } from '../services/catalogSeed.js';
import { productAutoName } from '../domain/defaults.js';
import { objectIdSchema } from './schemas.js';

export const catalogRouter = Router();

const name = z.string().trim().min(1, 'Nomini kiriting').max(300);
const positive = z.number().finite().min(0).max(1e7);

// Base shapes carry no defaults: PATCH uses `.partial()` of them, so omitted fields stay untouched.
// Creation fills defaults through `withDefaults` instead of zod `.default()`.
const rawBase = z.object({
  name,
  unit: z.string().trim().min(1).max(20),
  section: z.enum(RAW_SECTIONS),
  dailySection: z.enum(DAILY_SECTIONS).nullable(),
  order: z.number().int().min(0).max(10_000),
  norm: positive.nullable(),
  normDisplay: z.enum(NORM_DISPLAYS),
  perTonDisplay: z.enum(NORM_DISPLAYS),
  trackStock: z.boolean(),
  excludeFromSubtotal: z.boolean(),
  allocate: z.boolean(),
  hiddenInExport: z.boolean(),
  active: z.boolean(),
});
const RAW_DEFAULTS = {
  dailySection: null,
  norm: null,
  normDisplay: 'number',
  perTonDisplay: 'number',
  trackStock: true,
  excludeFromSubtotal: false,
  allocate: false,
  hiddenInExport: false,
  active: true,
} as const;
const rawSchema = rawBase
  .partial({
    dailySection: true,
    order: true,
    norm: true,
    normDisplay: true,
    perTonDisplay: true,
    trackStock: true,
    excludeFromSubtotal: true,
    allocate: true,
    hiddenInExport: true,
    active: true,
  })
  .transform((v) => ({ ...RAW_DEFAULTS, ...stripUndefined(v) }));
const rawPatchSchema = rawBase.partial();

const productBase = z.object({
  name,
  length: positive.refine((v) => v > 0, "Uzunlik 0 dan katta bo'lsin"),
  width: positive.refine((v) => v > 0, "Eni 0 dan katta bo'lsin"),
  thickness: positive.refine((v) => v > 0, "Qalinlik 0 dan katta bo'lsin"),
  density: positive.refine((v) => v > 0, "Zichlik 0 dan katta bo'lsin"),
  perPack: positive.refine((v) => v > 0, "Pachkadagi soni 0 dan katta bo'lsin"),
  section: z.enum(PRODUCT_SECTIONS),
  order: z.number().int().min(0).max(10_000),
  active: z.boolean(),
});
// Brigadiers add grades while filling a shift, so only the dimensions are required: a blank
// name becomes the workbook-style auto name and the section defaults to the main one.
const productSchema = productBase
  .extend({ name: z.string().trim().max(300).optional() })
  .partial({ section: true, order: true, active: true })
  .transform(({ name: given, section = 'main', active = true, order, ...dimensions }) => ({
    ...dimensions,
    section,
    active,
    order,
    name: given || productAutoName({ ...dimensions, section }),
  }));
const productPatchSchema = productBase.partial();

catalogRouter.get('/', async (req, res) => {
  const user = currentUser(req);
  const [raws, products] = await Promise.all([listRaws(), listProducts()]);
  // Test-only grades belong to hidden added brigades: other brigadiers never pick them; superadmin
  // sees them (badged) to manage them.
  const hideTestOnly = user.role === 'brigadier' && !(await isSandboxedBrigadier(user));
  const visible = hideTestOnly ? products.filter((p) => !p.testOnly) : products;
  ok(res, { raws, products: visible });
});

async function assertAllocationCapacity(excludeId: string | null): Promise<void> {
  const filter = excludeId ? { allocate: true, active: true, _id: { $ne: excludeId } } : { allocate: true, active: true };
  const count = await RawMaterial.countDocuments(filter);
  if (count >= MAX_ALLOCATION_COLUMNS) {
    throw new AppError('CONFLICT', `Mahsulotlar varag'ida ko'pi bilan ${MAX_ALLOCATION_COLUMNS} ta xom ashyo ustuni bo'ladi`).withKey('srv.cat.maxAlloc', { max: MAX_ALLOCATION_COLUMNS });
  }
}

async function nextOrder(model: Model<{ order: number }>): Promise<number> {
  const last = await model.findOne({}, { order: 1 }).sort({ order: -1 }).lean();
  return (last?.order ?? 0) + 1;
}

// ---- raw materials ----
catalogRouter.post('/raws', requirePerm('rawMaterials', 'create'), async (req, res) => {
  const body = parse(rawSchema, req.body);
  if (body.allocate && body.active) await assertAllocationCapacity(null);
  const doc = await RawMaterial.create({ ...body, order: body.order ?? (await nextOrder(RawMaterial as unknown as Model<{ order: number }>)) });
  await audit(currentUser(req), 'create', 'raw_material', { id: String(doc._id), name: doc.name });
  ok(res, rawToDto(doc.toObject()), 201);
});

catalogRouter.patch('/raws/:id', requirePerm('rawMaterials', 'update'), async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const body = parse(rawPatchSchema, req.body);
  const current = await RawMaterial.findById(id).lean();
  if (!current) throw notFound('Xom ashyo', 'srv.nf.raw');
  const willAllocate = (body.allocate ?? current.allocate) && (body.active ?? current.active);
  if (willAllocate && !(current.allocate && current.active)) await assertAllocationCapacity(id);
  const doc = await RawMaterial.findByIdAndUpdate(id, { $set: stripUndefined(body) }, { new: true, runValidators: true }).lean();
  await audit(currentUser(req), 'update', 'raw_material', { id, changes: body });
  ok(res, rawToDto(doc!));
});

catalogRouter.delete('/raws/:id', requirePerm('rawMaterials', 'delete'), (req, res) => removeItem(req, res, 'raw'));
catalogRouter.put('/raws/reorder', requirePerm('rawMaterials', 'update'), async (req, res) => {
  await reorder(req, RawMaterial as unknown as Model<{ order: number }>);
  ok(res, await listRaws());
});

// Bulk norm edit ("Me'yorlar" page): only the norm (and optionally the unit) changes, display modes and flags stay untouched.
const normsSchema = z.object({
  norms: z.array(z.object({ id: objectIdSchema, norm: positive.nullable(), unit: z.string().trim().min(1).max(20).optional() })).min(1).max(500),
});

catalogRouter.put('/raws/norms', requirePerm('norms', 'update'), async (req, res) => {
  const { norms } = parse(normsSchema, req.body);
  if (new Set(norms.map((n) => n.id)).size !== norms.length) throw new AppError('VALIDATION', 'Xom ashyo takrorlandi').withKey('srv.cat.rawDup');
  const found = await RawMaterial.countDocuments({ _id: { $in: norms.map((n) => n.id) } });
  if (found !== norms.length) throw notFound('Xom ashyo', 'srv.nf.raw');
  await RawMaterial.bulkWrite(norms.map(({ id, norm, unit }) => ({ updateOne: { filter: { _id: id }, update: { $set: unit === undefined ? { norm } : { norm, unit } } } } )));
  await audit(currentUser(req), 'update_norms', 'raw_material', { norms });
  ok(res, await listRaws());
});

// ---- products ----
// Any signed-in user may add a grade; an existing active one with the same dimensions is
// returned instead (200) so the shared catalog never gets duplicates.
// The warehouse and sales sides add a grade that is missing from the sale form's list.
catalogRouter.post('/products', requirePerm('products', 'create'), async (req, res) => {
  const parsed = parse(productSchema, req.body);
  // Placement and visibility stay with whoever may update grades: a brigadier's grade is appended, active.
  const user = currentUser(req);
  const body = can(user, 'products', 'update') ? parsed : { ...parsed, order: undefined, active: true };
  const testOnly = await isSandboxedBrigadier(user);
  const existing = await findActiveProduct(body);
  if (existing) {
    ok(res, productToDto(await promoteIfNeeded(existing, testOnly, req)));
    return;
  }
  try {
    const order = body.order ?? (await nextOrder(Product as unknown as Model<{ order: number }>));
    const doc = await Product.create({ ...body, order, testOnly });
    await audit(user, 'create', 'product', { id: String(doc._id), name: doc.name, testOnly });
    ok(res, productToDto(doc.toObject()), 201);
  } catch (err) {
    // A concurrent create of the same grade won the unique index: answer with that one.
    const winner = isOnlyDuplicateKeyError(err) ? await findActiveProduct(body) : null;
    if (!winner) throw err;
    ok(res, productToDto(await promoteIfNeeded(winner, testOnly, req)));
  }
});

type ProductLean = NonNullable<Awaited<ReturnType<typeof findActiveProduct>>>;

/** A core user adding a test-only grade makes it a regular grade (same natural key, one product). */
async function promoteIfNeeded(product: ProductLean, requestedTestOnly: boolean, req: Request): Promise<ProductLean> {
  if (requestedTestOnly || !product.testOnly) return product;
  const promoted = await Product.findOneAndUpdate({ _id: product._id }, { $set: { testOnly: false } }, { returnDocument: 'after' }).lean();
  await audit(currentUser(req), 'promote', 'product', { id: String(product._id), name: product.name });
  return promoted ?? product;
}

function findActiveProduct(spec: Record<(typeof PRODUCT_NATURAL_KEY)[number], unknown>) {
  const filter = Object.fromEntries(PRODUCT_NATURAL_KEY.map((field) => [field, spec[field]]));
  return Product.findOne({ ...filter, active: true }).lean();
}

catalogRouter.patch('/products/:id', requirePerm('products', 'update'), async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const body = parse(productPatchSchema, req.body);
  const doc = await Product.findByIdAndUpdate(id, { $set: stripUndefined(body) }, { new: true, runValidators: true }).lean();
  if (!doc) throw notFound('Mahsulot', 'srv.nf.product');
  await audit(currentUser(req), 'update', 'product', { id, changes: body });
  ok(res, productToDto(doc));
});

catalogRouter.delete('/products/:id', requirePerm('products', 'delete'), (req, res) => removeItem(req, res, 'product'));
catalogRouter.put('/products/reorder', requirePerm('products', 'update'), async (req, res) => {
  await reorder(req, Product as unknown as Model<{ order: number }>);
  ok(res, await listProducts());
});

async function removeItem(req: Request, res: Parameters<typeof ok>[0], kind: 'raw' | 'product'): Promise<void> {
  const id = parse(objectIdSchema, req.params.id);
  const model = (kind === 'raw' ? RawMaterial : Product) as unknown as Model<{ active: boolean; name: string }>;
  const doc = await model.findById(id).lean();
  if (!doc) throw notFound(kind === 'raw' ? 'Xom ashyo' : 'Mahsulot', kind === 'raw' ? 'srv.nf.raw' : 'srv.nf.product');
  const used = await Entry.exists({ item: id });
  if (used) {
    // History must keep its item: deactivate instead of deleting.
    await model.updateOne({ _id: id }, { $set: { active: false } });
    await audit(currentUser(req), 'deactivate', kind === 'raw' ? 'raw_material' : 'product', { id, name: doc.name });
    ok(res, { deactivated: true });
    return;
  }
  await model.deleteOne({ _id: id });
  await audit(currentUser(req), 'delete', kind === 'raw' ? 'raw_material' : 'product', { id, name: doc.name });
  ok(res, { deleted: true });
}

const reorderSchema = z.object({ ids: z.array(objectIdSchema).min(1).max(500) });

async function reorder(req: Request, model: Model<{ order: number }>): Promise<void> {
  const { ids } = parse(reorderSchema, req.body);
  await model.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: index + 1 } } } })));
  await audit(currentUser(req), 'reorder', model.modelName, { count: ids.length });
}

function stripUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
