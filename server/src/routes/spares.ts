// Internal warehouse (ichki ombor): spare parts for production with their receipts (kirim) and issues (chiqim).
// The owner of the warehouse (role `spares`) and the superadmin write; the production director and the general director read.
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { parseIsoDate } from '../domain/time.js';
import { currentUser } from '../lib/auth.js';
import { AppError, ok, parse } from '../lib/http.js';
import { SPARE_MOVE_KINDS, SpareItem, SpareMove } from '../models/Spare.js';
import { audit } from '../services/audit.js';
import { canWriteSpares } from '../services/permissions.js';
import { assertBalanceHolds, roundQty, spareItemViews } from '../services/spares.js';
import { dateSchema, objectIdSchema, yearMonthSchema } from './schemas.js';

export const sparesRouter = Router();

const MAX_QTY = 1_000_000_000;
/** Case-insensitive comparison of names ('en' is supported by every MongoDB build; 'uz' is not). */
const collation = { locale: 'en', strength: 2 } as const;

const itemBody = z.object({
  name: z.string().trim().min(1, 'Nomini kiriting').max(120, 'Nomi 120 belgidan oshmasin'),
  unit: z.string().trim().min(1, "O'lchov birligini kiriting (dona, kg, metr ...)").max(20, 'Birlik 20 belgidan oshmasin'),
  active: z.boolean().default(true),
});

const moveBody = z.object({
  item: objectIdSchema,
  date: dateSchema,
  kind: z.enum(SPARE_MOVE_KINDS),
  qty: z.number().finite().positive('Miqdor noldan katta bo‘lsin').max(MAX_QTY),
  party: z.string().trim().max(160, 'Matn 160 belgidan oshmasin').default(''),
  note: z.string().trim().max(500, 'Izoh 500 belgidan oshmasin').default(''),
});

const idParams = z.object({ id: objectIdSchema });

// Everyone allowed in reads; only the owner and the superadmin change anything.
sparesRouter.use((req, _res, next) => {
  if (req.method !== 'GET' && !canWriteSpares(currentUser(req))) {
    throw new AppError('FORBIDDEN', "Ichki omborni faqat ombor egasi va admin o'zgartiradi").withKey('srv.spare.writeRole');
  }
  next();
});

/** The month's picture: every item with its opening, receipts, issues and closing, and the month's movements. */
sparesRouter.get('/', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const [items, moves] = await Promise.all([
    spareItemViews(year, month),
    SpareMove.find({ date: { $gte: `${prefix}-01`, $lte: `${prefix}-31` } }).sort({ date: -1, createdAt: -1 }).lean(),
  ]);
  const names = new Map(items.map((i) => [i.id, i]));
  ok(res, {
    year,
    month,
    items,
    moves: moves.map((m) => ({
      id: String(m._id),
      item: String(m.item),
      itemName: names.get(String(m.item))?.name ?? '?',
      unit: names.get(String(m.item))?.unit ?? '',
      date: m.date,
      kind: m.kind,
      qty: m.qty,
      party: m.party ?? '',
      note: m.note ?? '',
    })),
  });
});

async function assertNameFree(name: string, exceptId?: string): Promise<void> {
  const same = await SpareItem.findOne({ name }).collation(collation).lean();
  if (same && String(same._id) !== exceptId) throw new AppError('CONFLICT', `"${name}" ro'yxatda allaqachon bor`).withKey('srv.spare.duplicate', { name });
}

sparesRouter.post('/items', async (req, res) => {
  const body = parse(itemBody, req.body);
  const user = currentUser(req);
  await assertNameFree(body.name);
  const by = new Types.ObjectId(user.id);
  const created = await SpareItem.create({ name: body.name, unit: body.unit, active: true, createdBy: by, updatedBy: by });
  await audit(user, 'create', 'spare-item', { id: String(created._id), name: body.name, unit: body.unit });
  ok(res, { id: String(created._id), name: created.name, unit: created.unit, active: true });
});

sparesRouter.put('/items/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const body = parse(itemBody, req.body);
  const user = currentUser(req);
  const item = await SpareItem.findById(id);
  if (!item) throw new AppError('NOT_FOUND', 'Ehtiyot qism topilmadi').withKey('srv.nf.spare');
  await assertNameFree(body.name, id);
  item.set({ name: body.name, unit: body.unit, active: body.active, updatedBy: new Types.ObjectId(user.id) });
  await item.save();
  await audit(user, 'update', 'spare-item', { id, name: body.name, unit: body.unit, active: body.active });
  ok(res, { id, name: item.name, unit: item.unit, active: item.active !== false });
});

async function assertItemExists(id: string): Promise<void> {
  if (!(await SpareItem.exists({ _id: id }))) throw new AppError('NOT_FOUND', 'Ehtiyot qism topilmadi').withKey('srv.nf.spare');
}

sparesRouter.post('/moves', async (req, res) => {
  const body = parse(moveBody, req.body);
  const user = currentUser(req);
  await assertItemExists(body.item);
  const qty = roundQty(body.qty);
  await assertBalanceHolds(body.item, { add: { date: body.date, kind: body.kind, qty } });
  const by = new Types.ObjectId(user.id);
  const created = await SpareMove.create({ item: body.item, date: body.date, kind: body.kind, qty, party: body.party, note: body.note, createdBy: by, updatedBy: by });
  await audit(user, 'create', 'spare-move', { id: String(created._id), item: body.item, date: body.date, kind: body.kind, qty });
  ok(res, { id: String(created._id) });
});

sparesRouter.put('/moves/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const body = parse(moveBody, req.body);
  const user = currentUser(req);
  const move = await SpareMove.findById(id);
  if (!move) throw new AppError('NOT_FOUND', 'Yozuv topilmadi').withKey('srv.nf.move');
  if (String(move.item) !== body.item) throw new AppError('VALIDATION', "Yozuvning ehtiyot qismini o'zgartirib bo'lmaydi: o'chirib, yangisini kiriting").withKey('srv.spare.itemChange');
  const qty = roundQty(body.qty);
  await assertBalanceHolds(move.item, { removeId: id, add: { date: body.date, kind: body.kind, qty } });
  move.set({ date: body.date, kind: body.kind, qty, party: body.party, note: body.note, updatedBy: new Types.ObjectId(user.id) });
  await move.save();
  await audit(user, 'update', 'spare-move', { id, item: body.item, date: body.date, kind: body.kind, qty });
  ok(res, { id });
});

sparesRouter.delete('/moves/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const user = currentUser(req);
  const move = await SpareMove.findById(id);
  if (!move) throw new AppError('NOT_FOUND', 'Yozuv topilmadi').withKey('srv.nf.move');
  await assertBalanceHolds(move.item, { removeId: id });
  await move.deleteOne();
  const { year, month } = parseIsoDate(move.date);
  await audit(user, 'delete', 'spare-move', { id, item: String(move.item), date: move.date, kind: move.kind, qty: move.qty, year, month });
  ok(res, {});
});
