// Raw-material intake ledger (КИРИМ): every delivery with its supplier, over any period.
// The accepted quantities of a day are mirrored into the warehouse `raw_in` entry, so stock and reports stay one source.
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Entry } from '../models/Entry.js';
import { Receipt } from '../models/Receipt.js';
import { AppError, ok, parse } from '../lib/http.js';
import { currentUser, type SessionUser } from '../lib/auth.js';
import { parseIsoDate } from '../domain/time.js';
import { isMonthLocked } from '../services/reports.js';
import { canWriteReceipts } from '../services/permissions.js';
import { audit } from '../services/audit.js';
import { dateSchema, objectIdSchema } from './schemas.js';
import { assertItemsExist, entryOps, writeEntries } from './shifts.js';

export const receiptsRouter = Router();

const MAX_ROWS = 5000;
const MAX_QTY = 1e9;
/** Label of the receipt that adopts a quantity entered by hand in the daily warehouse form. */
export const MANUAL_SUPPLIER = 'Kunlik ombor formasida kiritilgan';

const listQuery = z.object({
  from: dateSchema,
  to: dateSchema,
  item: objectIdSchema.optional(),
  supplier: z.string().trim().min(1).max(120).optional(),
});

receiptsRouter.get('/', async (req, res) => {
  const { from, to, item, supplier } = parse(listQuery, req.query);
  if (from > to) throw new AppError('VALIDATION', "Davr boshi oxiridan keyin bo'lishi mumkin emas");
  const filter: Record<string, unknown> = { date: { $gte: from, $lte: to } };
  if (item) filter.item = new Types.ObjectId(item);
  if (supplier) filter.supplier = supplier;
  const [rows, suppliers] = await Promise.all([
    Receipt.find(filter).sort({ date: 1, createdAt: 1 }).limit(MAX_ROWS + 1).lean(),
    Receipt.distinct('supplier'),
  ]);
  if (rows.length > MAX_ROWS) throw new AppError('VALIDATION', 'Davr juda uzun: qisqaroq davr tanlang');
  const months = [...new Set(rows.map((r) => `${r.year}-${String(r.month).padStart(2, '0')}`))];
  const lockedMonths: string[] = [];
  for (const key of months) {
    const [year, month] = key.split('-').map(Number);
    if (await isMonthLocked(year, month)) lockedMonths.push(key);
  }
  ok(res, {
    from,
    to,
    rows: rows.map((r) => view(r)),
    suppliers: suppliers.sort((a, b) => a.localeCompare(b)),
    lockedMonths,
  });
});

const receiptBody = z.object({
  date: dateSchema,
  item: objectIdSchema,
  invoiceQty: z.number().finite().min(0, "Miqdor manfiy bo'lishi mumkin emas").max(MAX_QTY),
  acceptedQty: z.number().finite().min(0, "Miqdor manfiy bo'lishi mumkin emas").max(MAX_QTY),
  supplier: z.string().trim().min(1, 'Korxona nomini kiriting').max(120),
  wagons: z.number().int().min(0).max(10_000).nullable().default(null),
  note: z.string().trim().max(500, "Izoh 500 belgidan oshmasin").default(''),
});

async function assertWritable(user: SessionUser, date: string): Promise<{ year: number; month: number }> {
  const { year, month } = parseIsoDate(date);
  const locked = await isMonthLocked(year, month);
  const decision = canWriteReceipts(user, locked);
  if (!decision.allowed) throw new AppError(locked ? 'LOCKED' : 'FORBIDDEN', decision.reason ?? 'Ruxsat yo‘q');
  return { year, month };
}

/** A day that already has a hand-entered raw_in keeps that quantity as its own receipt before ledger receipts replace it. */
async function adoptManualIntake(date: string, item: string, user: SessionUser): Promise<void> {
  const itemId = new Types.ObjectId(item);
  if (await Receipt.exists({ date, item: itemId })) return;
  const manual = await Entry.findOne({ date, kind: 'raw_in', item: itemId }).lean();
  if (!manual || manual.qty <= 0) return;
  const { year, month } = parseIsoDate(date);
  const by = new Types.ObjectId(user.id);
  await Receipt.create({ date, year, month, item: itemId, invoiceQty: manual.qty, acceptedQty: manual.qty, supplier: MANUAL_SUPPLIER, wagons: null, createdBy: by, updatedBy: by });
}

/** raw_in of the day = sum of accepted quantities of its receipts (cleared when none are left). */
async function syncRawIn(date: string, item: string, user: SessionUser): Promise<void> {
  const [row] = await Receipt.aggregate<{ total: number }>([
    { $match: { date, item: new Types.ObjectId(item) } },
    { $group: { _id: null, total: { $sum: '$acceptedQty' } } },
  ]);
  const { year, month } = parseIsoDate(date);
  await writeEntries(entryOps({ date, shift: null, brigade: null }, 'raw_in', { [item]: row?.total ?? 0 }, user, year, month));
}

function view(r: { _id: Types.ObjectId; date: string; item: Types.ObjectId; invoiceQty: number; acceptedQty: number; supplier: string; wagons?: number | null; note?: string | null }) {
  return {
    note: r.note ?? '',
    id: String(r._id),
    date: r.date,
    item: String(r.item),
    invoiceQty: r.invoiceQty,
    acceptedQty: r.acceptedQty,
    supplier: r.supplier,
    wagons: r.wagons ?? null,
  };
}

receiptsRouter.post('/', async (req, res) => {
  const body = parse(receiptBody, req.body);
  const user = currentUser(req);
  const { year, month } = await assertWritable(user, body.date);
  await assertItemsExist([body.item], []);
  await adoptManualIntake(body.date, body.item, user);
  const by = new Types.ObjectId(user.id);
  const created = await Receipt.create({ ...body, item: new Types.ObjectId(body.item), year, month, createdBy: by, updatedBy: by });
  await syncRawIn(body.date, body.item, user);
  await audit(user, 'create', 'receipt', { id: String(created._id), ...body });
  ok(res, view(created));
});

const idParams = z.object({ id: objectIdSchema });

receiptsRouter.put('/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const body = parse(receiptBody, req.body);
  const user = currentUser(req);
  const existing = await Receipt.findById(id);
  if (!existing) throw new AppError('NOT_FOUND', 'Kirim topilmadi');
  await assertWritable(user, existing.date);
  const { year, month } = await assertWritable(user, body.date);
  await assertItemsExist([body.item], []);
  const oldDate = existing.date;
  const oldItem = String(existing.item);
  const moved = oldDate !== body.date || oldItem !== body.item;
  if (moved) await adoptManualIntake(body.date, body.item, user);
  existing.set({ ...body, item: new Types.ObjectId(body.item), year, month, updatedBy: new Types.ObjectId(user.id) });
  await existing.save();
  await syncRawIn(body.date, body.item, user);
  if (moved) await syncRawIn(oldDate, oldItem, user);
  await audit(user, 'update', 'receipt', { id, ...body });
  ok(res, view(existing));
});

receiptsRouter.delete('/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const user = currentUser(req);
  const existing = await Receipt.findById(id);
  if (!existing) throw new AppError('NOT_FOUND', 'Kirim topilmadi');
  await assertWritable(user, existing.date);
  await Receipt.deleteOne({ _id: existing._id });
  await syncRawIn(existing.date, String(existing.item), user);
  await audit(user, 'delete', 'receipt', { id, date: existing.date, item: String(existing.item), acceptedQty: existing.acceptedQty, supplier: existing.supplier });
  ok(res, { id });
});
