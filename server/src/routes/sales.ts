// Sales (товар накладная): who bought what, how much, on which vehicle. An active sale takes its packs out of the
// finished-goods stock (the stock ledger reads the sales); cancelling puts them back. Sales never touch the monthly report.
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { buildNakladnoyWorkbook } from '../export/nakladnoy.js';
import { parseIsoDate } from '../domain/time.js';
import { currentUser, requirePerm, type SessionUser } from '../lib/auth.js';
import { AppError, ok, parse } from '../lib/http.js';
import { Counter, Sale } from '../models/Sale.js';
import { User } from '../models/User.js';
import { audit } from '../services/audit.js';
import { listProducts } from '../services/catalog.js';
import { canWriteSales } from '../services/permissions.js';
import { isMonthLocked } from '../services/reports.js';
import {
  assertStock,
  lastSeller,
  listLookups,
  nextNumber,
  rememberLookups,
  viewsOf,
  type LookupValue,
  type SaleView,
} from '../services/sales.js';
import { sendSaleToCreator } from '../services/saleTelegram.js';
import { getSettings } from '../services/settings.js';
import { sendDocument, telegramEnabled } from '../services/telegram.js';
import { dateSchema, objectIdSchema, yearMonthSchema } from './schemas.js';
import { assertItemsExist } from './shifts.js';

export const salesRouter = Router();

/** One nakladnoy has to fit a single sheet (two copies of it on one A4 page). */
const MAX_LINES = 12;
const MAX_PACKS = 1_000_000;

const text = (max: number) => z.string().trim().max(max, `Matn ${max} belgidan oshmasin`).default('');

const lineSchema = z.object({
  product: objectIdSchema,
  packs: z.number().int("Pachka soni butun bo'lsin").min(1, "Pachka soni 1 dan kam bo'lmasin").max(MAX_PACKS),
  price: z.number().finite().min(0, "Narx manfiy bo'lmasin").max(1e9).nullable().default(null),
});

const saleBody = z.object({
  date: dateSchema,
  sellerName: text(160),
  sellerAddress: text(200),
  customer: z.string().trim().min(1, 'Xaridor nomini kiriting').max(160),
  customerAddress: text(200),
  transport: text(60),
  vehicle: text(60),
  driver: text(100),
  driverPhone: text(40),
  guard: text(100),
  receiver: text(100),
  handedBy: text(100),
  note: text(500),
  lines: z
    .array(lineSchema)
    .min(1, "Kamida bitta mahsulot kiriting")
    .max(MAX_LINES, `Bitta nakladnoyda ${MAX_LINES} tadan ortiq mahsulot bo'lmasin (bir varaqqa sig'ishi uchun)`)
    .refine((lines) => new Set(lines.map((l) => l.product)).size === lines.length, 'Bir mahsulot ikki marta kiritilgan'),
});

type SaleBody = z.infer<typeof saleBody>;

const idParams = z.object({ id: objectIdSchema });

async function assertWritable(user: SessionUser, date: string, action: 'create' | 'update' | 'delete'): Promise<{ year: number; month: number }> {
  const { year, month } = parseIsoDate(date);
  const locked = await isMonthLocked(year, month);
  const decision = canWriteSales(user, locked, action);
  if (!decision.allowed) throw new AppError(locked ? 'LOCKED' : 'FORBIDDEN', decision.reason ?? 'Ruxsat yo‘q').withKey(decision.reasonKey ?? 'srv.perm.denied', decision.reasonParams);
  return { year, month };
}

const packsOf = (lines: { product: string | Types.ObjectId; packs: number }[]): Map<string, number> =>
  new Map(lines.map((l) => [String(l.product), l.packs]));

/** A nakladnoy saved without a seller takes the one of the last nakladnoy (the plant's own block before any was written). */
async function withSeller(body: SaleBody): Promise<SaleBody> {
  if (body.sellerName || body.sellerAddress) return body;
  const seller = await lastSeller();
  return { ...body, sellerName: seller.name, sellerAddress: seller.address };
}

const lookupsOf = (b: SaleBody): LookupValue[] => [
  { kind: 'seller', value: b.sellerName, extra: b.sellerAddress },
  { kind: 'customer', value: b.customer, extra: b.customerAddress },
  { kind: 'transport', value: b.transport },
  { kind: 'vehicle', value: b.vehicle },
  { kind: 'driver', value: b.driver, extra: b.driverPhone },
  { kind: 'guard', value: b.guard },
  { kind: 'receiver', value: b.receiver },
  { kind: 'keeper', value: b.handedBy },
];

async function loadView(id: string): Promise<SaleView> {
  const doc = await Sale.findById(id).lean();
  if (!doc) throw new AppError('NOT_FOUND', 'Sotuv topilmadi').withKey('srv.nf.sale');
  return (await viewsOf([doc]))[0];
}

// What the sale form needs: the sellable grades and the values picked from earlier sales.
salesRouter.get('/meta', async (_req, res) => {
  const [products, lookups, settings, seller] = await Promise.all([listProducts(), listLookups(), getSettings(), lastSeller()]);
  ok(res, {
    seller,
    products: products.filter((p) => p.active && !p.testOnly),
    lookups,
    defaultKeeper: settings.warehouse.productManagerName,
    maxLines: MAX_LINES,
  });
});

interface Summary {
  key: string;
  name: string;
  sales: number;
  packs: number;
  m3: number;
  tons: number;
  amount: number | null;
}

function summarize(sales: SaleView[], keyOf: (s: SaleView) => { key: string; name: string; packs: number; m3: number; tons: number; amount: number | null }[]): Summary[] {
  const byKey = new Map<string, Summary>();
  for (const sale of sales) {
    for (const part of keyOf(sale)) {
      const row = byKey.get(part.key) ?? { key: part.key, name: part.name, sales: 0, packs: 0, m3: 0, tons: 0, amount: null };
      row.sales += 1;
      row.packs += part.packs;
      row.m3 += part.m3;
      row.tons += part.tons;
      if (part.amount !== null) row.amount = (row.amount ?? 0) + part.amount;
      byKey.set(part.key, row);
    }
  }
  return [...byKey.values()].sort((a, b) => b.m3 - a.m3);
}

// The month's sales with the figures the warehouse manager reads: how much was sold, to whom, of which grade.
salesRouter.get('/', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  const docs = await Sale.find({ year, month }).sort({ date: -1, seq: -1, createdAt: -1 }).lean();
  const sales = await viewsOf(docs);
  const active = sales.filter((s) => s.status === 'active');
  const wholeSale = (s: SaleView) => [{ key: s.customer, name: s.customer, ...s.totals }];
  const perProduct = (s: SaleView) => s.lines.map((l) => ({ key: l.product, name: l.name, packs: l.packs, m3: l.m3, tons: l.tons, amount: l.amount }));
  ok(res, {
    year,
    month,
    locked: await isMonthLocked(year, month),
    sales,
    totals: {
      sales: active.length,
      packs: active.reduce((acc, s) => acc + s.totals.packs, 0),
      m3: active.reduce((acc, s) => acc + s.totals.m3, 0),
      tons: active.reduce((acc, s) => acc + s.totals.tons, 0),
    },
    byCustomer: summarize(active, wholeSale),
    byProduct: summarize(active, perProduct),
  });
});

salesRouter.get('/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await loadView(id));
});

// The nakladnoy as an Excel sheet: two copies on one A4 page.
salesRouter.get('/:id/export', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const sale = await loadView(id);
  const buffer = await buildNakladnoyWorkbook(sale);
  await audit(currentUser(req), 'export', 'sale', { id, number: sale.number });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const baseName = sale.number.replace('/', '-');
  // The file name starts with "Накладной"; the plain filename is the ASCII fallback for clients without filename*.
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="nakladnoy_${baseName.replace(/[^\w.-]/g, '_')}.xlsx"; filename*=UTF-8''${encodeURIComponent(`Накладной_${baseName}.xlsx`)}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

/** The nakladnoy as a PDF, built on demand. The PDF code and its embedded font load on first use, like the Excel one. */
async function nakladnoyPdf(id: string): Promise<{ sale: SaleView; buffer: Buffer; fileName: string }> {
  const sale = await loadView(id);
  const { buildNakladnoyPdf } = await import('../export/nakladnoyPdf.js');
  return { sale, buffer: await buildNakladnoyPdf(sale), fileName: `nakladnoy_${sale.number.replace(/[^\w.-]/g, '-')}.pdf` };
}

// The nakladnoy as a PDF to print: two copies on one A4 page.
salesRouter.get('/:id/pdf', async (req, res) => {
  const { id } = parse(idParams, req.params);
  const { sale, buffer, fileName } = await nakladnoyPdf(id);
  await audit(currentUser(req), 'export', 'sale', { id, number: sale.number, format: 'pdf' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(`Накладной_${sale.number.replace('/', '-')}.pdf`)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

// The nakladnoy PDF goes to the signed-in user's own Telegram.
salesRouter.post('/:id/telegram', requirePerm('sales', 'read'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  const user = currentUser(req);
  if (!telegramEnabled()) throw new AppError('VALIDATION', 'Telegram bot hali sozlanmagan').withKey('srv.tg.notConfigured');
  const row = await User.findById(user.id).select('telegramChatId').lean();
  if (!row?.telegramChatId) throw new AppError('VALIDATION', 'Telegram profilga ulanmagan: Profil sahifasida «Telegramni ulash» tugmasini bosing').withKey('srv.sale.noTelegram');
  const { sale, buffer, fileName } = await nakladnoyPdf(id);
  const sent = await sendDocument(row.telegramChatId, fileName, buffer, `Накладной ${sale.number} · ${sale.customer}`);
  if (!sent) throw new AppError('VALIDATION', "Telegramga yuborib bo'lmadi, birozdan so'ng qayta urinib ko'ring").withKey('srv.sale.telegramFailed');
  await audit(user, 'export', 'sale', { id, number: sale.number, format: 'telegram' });
  ok(res, { sent: true });
});

const storedFields = (body: SaleBody, handedBy: string) => ({
  ...body,
  handedBy,
  lines: body.lines.map((l) => ({ product: new Types.ObjectId(l.product), packs: l.packs, price: l.price })),
});

salesRouter.post('/', requirePerm('sales', 'create'), async (req, res) => {
  const body = await withSeller(parse(saleBody, req.body));
  const user = currentUser(req);
  const { year, month } = await assertWritable(user, body.date, 'create');
  const productIds = body.lines.map((l) => l.product);
  await assertItemsExist([], productIds);
  await assertStock(body.date, packsOf(body.lines), new Map());
  const { seq, number } = await nextNumber(year, month);
  const handedBy = body.handedBy || (await getSettings()).warehouse.productManagerName;
  const by = new Types.ObjectId(user.id);
  const created = await Sale.create({ ...storedFields(body, handedBy), number, seq, year, month, createdBy: by, updatedBy: by });
  await rememberLookups(lookupsOf({ ...body, handedBy }));
  await audit(user, 'create', 'sale', { id: String(created._id), number, date: body.date, customer: body.customer, lines: body.lines });
  const view = await loadView(String(created._id));
  await sendSaleToCreator(user, view, 'create');
  ok(res, view);
});

salesRouter.put('/:id', requirePerm('sales', 'update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  const body = await withSeller(parse(saleBody, req.body));
  const user = currentUser(req);
  const existing = await Sale.findById(id);
  if (!existing) throw new AppError('NOT_FOUND', 'Sotuv topilmadi').withKey('srv.nf.sale');
  if (existing.status === 'cancelled') throw new AppError('CONFLICT', "Bekor qilingan sotuvni o'zgartirib bo'lmaydi").withKey('srv.sale.cancelledEdit');
  await assertWritable(user, existing.date, 'update');
  const { year, month } = await assertWritable(user, body.date, 'update');
  if (year !== existing.year || month !== existing.month) {
    throw new AppError('VALIDATION', "Sana boshqa oyga o'tkazilmaydi: sotuvni bekor qilib, yangisini kiriting").withKey('srv.sale.otherMonth');
  }
  const productIds = body.lines.map((l) => l.product);
  await assertItemsExist([], productIds);
  // The packs this sale already holds are in the balance of every later day: they count as available again.
  const release = existing.date <= body.date ? packsOf(existing.lines) : new Map<string, number>();
  await assertStock(body.date, packsOf(body.lines), release);
  const handedBy = body.handedBy || (await getSettings()).warehouse.productManagerName;
  existing.set({ ...storedFields(body, handedBy), updatedBy: new Types.ObjectId(user.id) });
  await existing.save();
  await rememberLookups(lookupsOf({ ...body, handedBy }));
  await audit(user, 'update', 'sale', { id, number: existing.number, date: body.date, customer: body.customer, lines: body.lines });
  const view = await loadView(id);
  await sendSaleToCreator(user, view, 'update');
  ok(res, view);
});

salesRouter.post('/:id/cancel', requirePerm('sales', 'update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  const user = currentUser(req);
  const existing = await Sale.findById(id);
  if (!existing) throw new AppError('NOT_FOUND', 'Sotuv topilmadi').withKey('srv.nf.sale');
  if (existing.status === 'cancelled') throw new AppError('CONFLICT', 'Sotuv allaqachon bekor qilingan').withKey('srv.sale.alreadyCancelled');
  await assertWritable(user, existing.date, 'update');
  existing.set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: new Types.ObjectId(user.id), updatedBy: new Types.ObjectId(user.id) });
  await existing.save();
  await audit(user, 'cancel', 'sale', { id, number: existing.number, date: existing.date, customer: existing.customer });
  ok(res, await loadView(id));
});

/**
 * Permanently deletes a nakladnoy (superadmin only). Its packs go back to the stock like a cancelled sale's, and the
 * month's number counter is set back to the highest number still in use, so a deleted last number is issued again.
 */
salesRouter.delete('/:id', requirePerm('sales', 'delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  const user = currentUser(req);
  const existing = await Sale.findById(id);
  if (!existing) throw new AppError('NOT_FOUND', 'Sotuv topilmadi').withKey('srv.nf.sale');
  await assertWritable(user, existing.date, 'delete');
  await existing.deleteOne();
  const { year, month } = existing;
  const last = await Sale.findOne({ year, month, seq: { $exists: true } }, { seq: 1 }).sort({ seq: -1 }).lean();
  await Counter.updateOne({ _id: `sale:${year}-${month}` }, { $set: { seq: last?.seq ?? 0 } });
  await audit(user, 'delete', 'sale', { id, number: existing.number, date: existing.date, customer: existing.customer, status: existing.status });
  ok(res, { id });
});
