// The administrator's alert rules: who receives which warning, the thresholds and the late-report delay.
import { Router } from 'express';
import { currentUser, requirePerm } from '../lib/auth.js';
import { ok, parse } from '../lib/http.js';
import { User } from '../models/User.js';
import { alertsSchema, DEFAULT_RECIPIENT_ROLES, getAlerts, saveAlerts } from '../services/alerts.js';
import { audit } from '../services/audit.js';

export const alertsRouter = Router();

alertsRouter.get('/', requirePerm('settings', 'read'), async (_req, res) => {
  const [config, users] = await Promise.all([getAlerts(), User.find({ active: true }).sort({ fullName: 1 }).select('fullName username role brigade telegramChatId').lean()]);
  ok(res, {
    config,
    defaultRoles: DEFAULT_RECIPIENT_ROLES,
    candidates: users.map((u) => ({
      id: String(u._id),
      name: u.fullName || u.username,
      username: u.username,
      role: u.role,
      brigade: u.brigade ?? null,
      telegram: typeof u.telegramChatId === 'string' && u.telegramChatId !== '',
    })),
  });
});

alertsRouter.put('/', requirePerm('settings', 'update'), async (req, res) => {
  const before = await getAlerts();
  const saved = await saveAlerts(parse(alertsSchema, req.body));
  await audit(currentUser(req), 'update', 'alerts', { before, after: saved });
  ok(res, saved);
});
