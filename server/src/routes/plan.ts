// The production plan: the month's target in tons and how far the plant has got (the page and the dashboard card).
import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requirePerm } from '../lib/auth.js';
import { ok, parse } from '../lib/http.js';
import { audit } from '../services/audit.js';
import { getPlanProgress, savePlan } from '../services/plan.js';
import { yearMonthSchema } from './schemas.js';

export const planRouter = Router();

planRouter.get('/', requirePerm('plan', 'read'), async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  ok(res, await getPlanProgress(year, month));
});

const planBody = yearMonthSchema.extend({ tons: z.number().finite().min(0, "Reja manfiy bo'lishi mumkin emas").max(1_000_000) });

planRouter.put('/', requirePerm('plan', 'update'), async (req, res) => {
  const body = parse(planBody, req.body);
  const before = await getPlanProgress(body.year, body.month);
  await savePlan(body.year, body.month, body.tons, currentUser(req).id);
  await audit(currentUser(req), 'save', 'plan', { year: body.year, month: body.month, before: before.planTons, after: body.tons });
  ok(res, await getPlanProgress(body.year, body.month));
});
