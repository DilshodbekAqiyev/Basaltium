import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Model } from 'mongoose';
import { Product, RawMaterial } from '../models/Catalog.js';
import { Entry } from '../models/Entry.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { currentUser, requireSuperadmin } from '../lib/auth.js';
import { MAX_ALLOCATION_COLUMNS, NORM_DISPLAYS, PRODUCT_SECTIONS, RAW_SECTIONS } from '../domain/types.js';
import { listProducts, listRaws, productToDto, rawToDto } from '../services/catalog.js';
import { audit } from '../services/audit.js';
import { objectIdSchema } from './schemas.js';

export const catalogRouter = Router();

const name = z.string().trim().min(1, 'Nomini kiriting').max(300);
const positive = z.number().finite().min(0).max(1e7);

const rawSchema = z.object({
  name,
  unit: z.string().trim().min(1).max(20),
  section: z.enum(RAW_SECTIONS),
  order: z.number().int().min(0).max(10_000).optional(),
  norm: positive.nullable().default(null),
  normDisplay: z.enum(NORM_DISPLAYS).default('number'),
  perTonDisplay: z.enum(NORM_DISPLAYS).default('number'),
  trackStock: z.boolean().default(true),
  excludeFromSubtotal: z.boolean().default(false),
  allocate: z.boolean().default(false),
  hiddenInExport: z.boolean().default(false),
  active: z.boolean().default(true),
});

const productSchema = z.object({
  name,
  length: positive.refine((v) => v > 0, "Uzunlik 0 dan katta bo'lsin"),
  width: positive.refine((v) => v > 0, "Eni 0 dan katta bo'lsin"),
  thickness: positive.refine((v) => v > 0, "Qalinlik 0 dan katta bo'lsin"),
  density: positive.refine((v) => v > 0, "Zichlik 0 dan katta bo'lsin"),
  perPack: positive.refine((v) => v > 0, "Pachkadagi soni 0 dan katta bo'lsin"),
  section: z.enum(PRODUCT_SECTIONS),
  order: z.number().int().min(0).max(10_000).optional(),
  active: z.boolean().default(true),
});

catalogRouter.get('/', async (_req, res) => {
  const [raws, products] = await Promise.all([listRaws(), listProducts()]);
  ok(res, { raws, products });
});

async function assertAllocationCapacity(excludeId: string | null): Promise<void> {
  const filter = excludeId ? { allocate: true, active: true, _id: { $ne: excludeId } } : { allocate: true, active: true };
  const count = await RawMaterial.countDocuments(filter);
  if (count >= MAX_ALLOCATION_COLUMNS) {
    throw new AppError('CONFLICT', `Mahsulotlar varag'ida ko'pi bilan ${MAX_ALLOCATION_COLUMNS} ta xom ashyo ustuni bo'ladi`);
  }
}

async function nextOrder(model: Model<{ order: number }>): Promise<number> {
  const last = await model.findOne({}, { order: 1 }).sort({ order: -1 }).lean();
  return (last?.order ?? 0) + 1;
}

// ---- raw materials ----
catalogRouter.post('/raws', requireSuperadmin, async (req, res) => {
  const body = parse(rawSchema, req.body);
  if (body.allocate && body.active) await assertAllocationCapacity(null);
  const doc = await RawMaterial.create({ ...body, order: body.order ?? (await nextOrder(RawMaterial as unknown as Model<{ order: number }>)) });
  await audit(currentUser(req), 'create', 'raw_material', { id: String(doc._id), name: doc.name });
  ok(res, rawToDto(doc.toObject()), 201);
});

catalogRouter.patch('/raws/:id', requireSuperadmin, async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const body = parse(rawSchema.partial(), req.body);
  const current = await RawMaterial.findById(id).lean();
  if (!current) throw notFound('Xom ashyo');
  const willAllocate = (body.allocate ?? current.allocate) && (body.active ?? current.active);
  if (willAllocate && !(current.allocate && current.active)) await assertAllocationCapacity(id);
  const doc = await RawMaterial.findByIdAndUpdate(id, { $set: stripUndefined(body) }, { new: true, runValidators: true }).lean();
  await audit(currentUser(req), 'update', 'raw_material', { id, changes: body });
  ok(res, rawToDto(doc!));
});

catalogRouter.delete('/raws/:id', requireSuperadmin, (req, res) => removeItem(req, res, 'raw'));
catalogRouter.put('/raws/reorder', requireSuperadmin, async (req, res) => {
  await reorder(req, RawMaterial as unknown as Model<{ order: number }>);
  ok(res, await listRaws());
});

// ---- products ----
catalogRouter.post('/products', requireSuperadmin, async (req, res) => {
  const body = parse(productSchema, req.body);
  const doc = await Product.create({ ...body, order: body.order ?? (await nextOrder(Product as unknown as Model<{ order: number }>)) });
  await audit(currentUser(req), 'create', 'product', { id: String(doc._id), name: doc.name });
  ok(res, productToDto(doc.toObject()), 201);
});

catalogRouter.patch('/products/:id', requireSuperadmin, async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const body = parse(productSchema.partial(), req.body);
  const doc = await Product.findByIdAndUpdate(id, { $set: stripUndefined(body) }, { new: true, runValidators: true }).lean();
  if (!doc) throw notFound('Mahsulot');
  await audit(currentUser(req), 'update', 'product', { id, changes: body });
  ok(res, productToDto(doc));
});

catalogRouter.delete('/products/:id', requireSuperadmin, (req, res) => removeItem(req, res, 'product'));
catalogRouter.put('/products/reorder', requireSuperadmin, async (req, res) => {
  await reorder(req, Product as unknown as Model<{ order: number }>);
  ok(res, await listProducts());
});

async function removeItem(req: Request, res: Parameters<typeof ok>[0], kind: 'raw' | 'product'): Promise<void> {
  const id = parse(objectIdSchema, req.params.id);
  const model = (kind === 'raw' ? RawMaterial : Product) as unknown as Model<{ active: boolean; name: string }>;
  const doc = await model.findById(id).lean();
  if (!doc) throw notFound(kind === 'raw' ? 'Xom ashyo' : 'Mahsulot');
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
