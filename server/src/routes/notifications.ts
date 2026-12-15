// The administrator's in-app notifications: what changed in the system, newest first, and a way to mark them read.
import { Router } from 'express';
import { z } from 'zod';
import { ok, parse } from '../lib/http.js';
import { currentUser } from '../lib/auth.js';
import { Notification } from '../models/Notification.js';
import { isExpoPushToken, removePushToken, savePushToken } from '../services/push.js';
import { objectIdSchema } from './schemas.js';

export const notificationsRouter = Router();

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });
const readBody = z.object({ ids: z.array(objectIdSchema).max(100).optional() });

notificationsRouter.get('/', async (req, res) => {
  const { limit } = parse(listQuery, req.query);
  const recipient = currentUser(req).id;
  const [rows, unread] = await Promise.all([
    Notification.find({ recipient }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ recipient, readAt: null }),
  ]);
  ok(res, {
    unread,
    items: rows.map((row) => ({
      id: String(row._id),
      title: row.title,
      body: row.body,
      action: row.action,
      entity: row.entity,
      actor: row.actor,
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
    })),
  });
});

const pushTokenBody = z.object({ token: z.string().trim().max(200).refine(isExpoPushToken, "Noto'g'ri push token") });

/** The phone tells the server where to push: called after sign-in once the user allowed notifications. */
notificationsRouter.put('/push-token', async (req, res) => {
  const { token } = parse(pushTokenBody, req.body);
  await savePushToken(currentUser(req).id, token);
  ok(res, {});
});

/** The phone signs out: its token stops receiving this user's notices. */
notificationsRouter.delete('/push-token', async (req, res) => {
  const { token } = parse(pushTokenBody, req.query);
  await removePushToken(currentUser(req).id, token);
  ok(res, {});
});

/** Marks the named notifications read, or every unread one when no ids are given. */
notificationsRouter.post('/read', async (req, res) => {
  const { ids } = parse(readBody, req.body ?? {});
  const filter = { recipient: currentUser(req).id, readAt: null, ...(ids ? { _id: { $in: ids } } : {}) };
  const result = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  ok(res, { marked: result.modifiedCount });
});
