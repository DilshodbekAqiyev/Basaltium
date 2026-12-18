// Downtime log: when a brigade's line did not run during a shift, for how long and why, with the month's totals.
import { Router } from 'express';
import { z } from 'zod';
import { DOWNTIME_REASONS, MAX_DOWNTIME_MINUTES, type DowntimeReason } from '../domain/operations.js';
import { parseIsoDate } from '../domain/time.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { notFound, ok, parse } from '../lib/http.js';
import { Downtime } from '../models/Operations.js';
import { audit } from '../services/audit.js';
import { assertBrigadeAccess, authorNames, visibleBrigade } from '../services/operations.js';
import { brigadeNumberSchema, dateSchema, objectIdSchema, shiftSchema, yearMonthSchema } from './schemas.js';

export const downtimeRouter = Router();

downtimeRouter.get('/', requirePerm('downtime', 'read'), async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  const only = visibleBrigade(currentUser(req));
  const rows = await Downtime.find({ year, month, ...(only === null ? {} : { brigade: only }) }).sort({ date: -1, createdAt: -1 }).lean();
  const names = await authorNames(rows.map((r) => r.createdBy));
  const byReason = new Map<DowntimeReason, { minutes: number; count: number }>();
  const byBrigade = new Map<number, number>();
  for (const row of rows) {
    const reason = byReason.get(row.reason) ?? { minutes: 0, count: 0 };
    byReason.set(row.reason, { minutes: reason.minutes + row.minutes, count: reason.count + 1 });
    byBrigade.set(row.brigade, (byBrigade.get(row.brigade) ?? 0) + row.minutes);
  }
  ok(res, {
    totalMinutes: rows.reduce((sum, r) => sum + r.minutes, 0),
    byReason: [...byReason].map(([reason, v]) => ({ reason, ...v })).sort((a, b) => b.minutes - a.minutes),
    byBrigade: [...byBrigade].map(([brigade, minutes]) => ({ brigade, minutes })).sort((a, b) => b.minutes - a.minutes),
    items: rows.map((r) => ({
      id: String(r._id),
      date: r.date,
      shift: r.shift,
      brigade: r.brigade,
      minutes: r.minutes,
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
  minutes: z.number().int("Daqiqa butun son bo'lsin").min(1, "Kamida 1 daqiqa").max(MAX_DOWNTIME_MINUTES, "Smena 12 soatdan uzun emas"),
  reason: z.enum(DOWNTIME_REASONS),
  note: z.string().trim().max(300, "Izoh 300 belgidan oshmasin").default(''),
});

downtimeRouter.post('/', requirePerm('downtime', 'create'), async (req, res) => {
  const user = currentUser(req);
  const input = parse(body, req.body);
  assertBrigadeAccess(user, input.brigade);
  const { year, month } = parseIsoDate(input.date);
  const row = await Downtime.create({ ...input, year, month, createdBy: user.id });
  await audit(user, 'create', 'downtime', { date: input.date, brigade: input.brigade, shift: input.shift, minutes: input.minutes, reason: input.reason });
  ok(res, { id: String(row._id) }, 201);
});

downtimeRouter.delete('/:id', requirePerm('downtime', 'delete'), async (req, res) => {
  const user = currentUser(req);
  const { id } = parse(z.object({ id: objectIdSchema }), req.params);
  const row = await Downtime.findById(id);
  if (!row) throw notFound('Yozuv', 'srv.nf.record');
  assertBrigadeAccess(user, row.brigade);
  await row.deleteOne();
  await audit(user, 'delete', 'downtime', { date: row.date, brigade: row.brigade, minutes: row.minutes, reason: row.reason });
  ok(res, {});
});
