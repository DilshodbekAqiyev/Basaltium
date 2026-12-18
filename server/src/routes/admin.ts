// Settings (read: everyone, write: superadmin) and the audit log (superadmin).
import { Router } from 'express';
import { z } from 'zod';
import { ok, parse } from '../lib/http.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { getSettings, saveSettings, settingsSchema } from '../services/settings.js';
import { audit } from '../services/audit.js';
import { AuditLog } from '../models/Period.js';

export const settingsRouter = Router();

settingsRouter.get('/', async (_req, res) => {
  ok(res, await getSettings());
});

settingsRouter.put('/', requirePerm('settings', 'update'), async (req, res) => {
  const body = parse(settingsSchema, req.body);
  const saved = await saveSettings(body);
  await audit(currentUser(req), 'update', 'settings', {});
  ok(res, saved);
});

export const auditRouter = Router();

const auditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  before: z.iso.datetime().optional(),
});

auditRouter.get('/', requirePerm('audit', 'read'), async (req, res) => {
  const { limit, before } = parse(auditQuery, req.query);
  const filter = before ? { createdAt: { $lt: new Date(before) } } : {};
  const rows = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  ok(
    res,
    rows.map((r) => ({
      id: String(r._id),
      createdAt: (r as { createdAt?: Date }).createdAt?.toISOString() ?? null,
      username: r.username,
      action: r.action,
      entity: r.entity,
      details: r.details ?? {},
    })),
  );
});
