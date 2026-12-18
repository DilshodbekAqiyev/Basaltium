// Customer debts: what each customer owes (their sales less their payments) and the payments received.
import { Router } from 'express';
import { z } from 'zod';
import { parseIsoDate } from '../domain/time.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { notFound, ok, parse } from '../lib/http.js';
import { Payment } from '../models/Operations.js';
import { audit } from '../services/audit.js';
import { customerBalances } from '../services/debts.js';
import { authorNames } from '../services/operations.js';
import { dateSchema, objectIdSchema } from './schemas.js';

export const debtsRouter = Router();

const MAX_PAYMENTS_LISTED = 300;

debtsRouter.get('/', requirePerm('debts', 'read'), async (_req, res) => {
  const customers = await customerBalances();
  ok(res, {
    totalDebt: customers.reduce((sum, c) => sum + Math.max(c.debt, 0), 0),
    customers,
  });
});

const listQuery = z.object({ customer: z.string().trim().max(200).optional() });

debtsRouter.get('/payments', requirePerm('debts', 'read'), async (req, res) => {
  const { customer } = parse(listQuery, req.query);
  const rows = await Payment.find(customer ? { customer: new RegExp(`^${customer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } : {})
    .sort({ date: -1, createdAt: -1 })
    .limit(MAX_PAYMENTS_LISTED)
    .lean();
  const names = await authorNames(rows.map((r) => r.createdBy));
  ok(res, {
    items: rows.map((r) => ({ id: String(r._id), customer: r.customer, date: r.date, amount: r.amount, note: r.note, author: names.get(String(r.createdBy)) ?? '' })),
  });
});

const paymentBody = z.object({
  customer: z.string().trim().min(1, 'Mijoz nomini kiriting').max(200, 'Nom 200 belgidan oshmasin'),
  date: dateSchema,
  amount: z.number().finite().min(1, "To'lov summasi 1 dan kam bo'lmasin").max(1e13),
  note: z.string().trim().max(300, 'Izoh 300 belgidan oshmasin').default(''),
});

debtsRouter.post('/payments', requirePerm('debts', 'create'), async (req, res) => {
  const user = currentUser(req);
  const input = parse(paymentBody, req.body);
  const { year, month } = parseIsoDate(input.date);
  const row = await Payment.create({ ...input, year, month, createdBy: user.id });
  await audit(user, 'create', 'debts', { customer: input.customer, date: input.date, amount: input.amount });
  ok(res, { id: String(row._id) }, 201);
});

debtsRouter.delete('/payments/:id', requirePerm('debts', 'delete'), async (req, res) => {
  const user = currentUser(req);
  const { id } = parse(z.object({ id: objectIdSchema }), req.params);
  const row = await Payment.findById(id);
  if (!row) throw notFound("To'lov", 'srv.nf.record');
  await row.deleteOne();
  await audit(user, 'delete', 'debts', { customer: row.customer, date: row.date, amount: row.amount });
  ok(res, {});
});
