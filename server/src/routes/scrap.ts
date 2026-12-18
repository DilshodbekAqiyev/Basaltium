// Scrap log: packs of a grade written off in a shift and why, with the month's totals. It records what was lost and
// does not touch the stock or the monthly report.
import { Router } from 'express';
import { z } from 'zod';
import { SCRAP_REASONS, type ScrapReason } from '../domain/operations.js';
import { parseIsoDate } from '../domain/time.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { Product } from '../models/Catalog.js';
import { Scrap } from '../models/Operations.js';
import { audit } from '../services/audit.js';
import { assertBrigadeAccess, authorNames, visibleBrigade } from '../services/operations.js';
import { brigadeNumberSchema, dateSchema, objectIdSchema, shiftSchema, yearMonthSchema } from './schemas.js';

export const scrapRouter = Router();

scrapRouter.get('/', requirePerm('scrap', 'read'), async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  const only = visibleBrigade(currentUser(req));
  const rows = await Scrap.find({ year, month, ...(only === null ? {} : { brigade: only }) }).sort({ date: -1, createdAt: -1 }).lean();
  const [names, products] = await Promise.all([authorNames(rows.map((r) => r.createdBy)), Product.find({ _id: { $in: [...new Set(rows.map((r) => String(r.product)))] } }).select('name').lean()]);
  const productName = new Map(products.map((p) => [String(p._id), p.name]));
  const byReason = new Map<ScrapReason, number>();
  const byBrigade = new Map<number, number>();
  for (const row of rows) {
    byReason.set(row.reason, (byReason.get(row.reason) ?? 0) + row.packs);
    byBrigade.set(row.brigade, (byBrigade.get(row.brigade) ?? 0) + row.packs);
  }
  ok(res, {
    totalPacks: rows.reduce((sum, r) => sum + r.packs, 0),
    byReason: [...byReason].map(([reason, packs]) => ({ reason, packs })).sort((a, b) => b.packs - a.packs),
    byBrigade: [...byBrigade].map(([brigade, packs]) => ({ brigade, packs })).sort((a, b) => b.packs - a.packs),
    items: rows.map((r) => ({
      id: String(r._id),
      date: r.date,
      shift: r.shift,
      brigade: r.brigade,
      product: String(r.product),
      productName: productName.get(String(r.product)) ?? '?',
      packs: r.packs,
      reason: r.reason,
      note: r.note,
      author: names.get(String(r.createdBy)) ?? '',
    })),
  });
});

const body = z.object({
  date: dateSchema,
  shift: shiftSchema,
  brigade: brigadeNumberSchema,
  product: objectIdSchema,
  packs: z.number().finite().positive('Pachka soni noldan katta bo‘lsin').max(100_000),
  reason: z.enum(SCRAP_REASONS),
  note: z.string().trim().max(300, 'Izoh 300 belgidan oshmasin').default(''),
});

scrapRouter.post('/', requirePerm('scrap', 'create'), async (req, res) => {
  const user = currentUser(req);
  const input = parse(body, req.body);
  assertBrigadeAccess(user, input.brigade);
  const product = await Product.findOne({ _id: input.product, active: true }).select('name').lean();
  if (!product) throw new AppError('VALIDATION', 'Mahsulot topilmadi').withKey('srv.nf.product');
  const { year, month } = parseIsoDate(input.date);
  const row = await Scrap.create({ ...input, year, month, createdBy: user.id });
  await audit(user, 'create', 'scrap', { date: input.date, brigade: input.brigade, shift: input.shift, name: product.name, packs: input.packs, reason: input.reason });
  ok(res, { id: String(row._id) }, 201);
});

scrapRouter.delete('/:id', requirePerm('scrap', 'delete'), async (req, res) => {
  const user = currentUser(req);
  const { id } = parse(z.object({ id: objectIdSchema }), req.params);
  const row = await Scrap.findById(id);
  if (!row) throw notFound('Yozuv', 'srv.nf.record');
  assertBrigadeAccess(user, row.brigade);
  await row.deleteOne();
  await audit(user, 'delete', 'scrap', { date: row.date, brigade: row.brigade, packs: row.packs, reason: row.reason });
  ok(res, {});
});
