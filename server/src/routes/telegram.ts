// Telegram bot routes. Public: the webhook Telegram posts to and the cron that sends shift reminders (each guarded by a secret).
// Signed in: link/unlink the own chat, invite a brigade's workers, message them.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { consumeLimit } from '../lib/security.js';
import { can } from '../domain/permissionRegistry.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { AttendanceWorker } from '../models/Attendance.js';
import { User } from '../models/User.js';
import { audit } from '../services/audit.js';
import { runBackup } from '../services/backup.js';
import { sendDailySummary } from '../services/dailySummary.js';
import { sendScheduledReports } from '../services/periodReports.js';
import { sendPendingApprovals } from '../services/shiftApproval.js';
import { checkLateShifts } from '../services/lateShift.js';
import {
  botUsername,
  handleUpdate,
  inviteLink,
  isWebhookSecret,
  notifyWorkers,
  registerWebhook,
  remindUnmarkedAttendance,
  telegramEnabled,
  testBot,
  webhookUrl,
} from '../services/telegram.js';
import { assertCanWrite } from './attendance.js';
import { brigadeNumberSchema, objectIdSchema } from './schemas.js';

const MAX_MESSAGE_CHARS = 1_000;
const NOTIFY_LIMIT = 30;
const NOTIFY_WINDOW_MS = 10 * 60_000;

function requireBot(): void {
  if (!telegramEnabled()) throw new AppError('VALIDATION', 'Telegram bot hali sozlanmagan').withKey('srv.tg.notConfigured');
}

/** Compares two secrets without leaking where they differ. */
function sameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

export const telegramPublicRouter = Router();

telegramPublicRouter.post('/webhook', async (req, res) => {
  if (!isWebhookSecret(req.headers['x-telegram-bot-api-secret-token'])) throw new AppError('FORBIDDEN', "Ruxsat yo'q").withKey('srv.tg.forbidden');
  try {
    await handleUpdate(req.body);
  } catch (error) {
    // Always answer 200: Telegram would redeliver the same update over and over.
    console.error('telegram webhook failed', error);
  }
  ok(res, {});
});

/** Vercel Cron authenticates with `Authorization: Bearer <CRON_SECRET>`. */
function requireCron(req: Request): void {
  const secret = config.cronSecret;
  if (!secret) throw new AppError('FORBIDDEN', 'Cron sozlanmagan').withKey('srv.tg.cronNotConfigured');
  if (!sameSecret(req.headers.authorization ?? '', `Bearer ${secret}`)) throw new AppError('FORBIDDEN', "Ruxsat yo'q").withKey('srv.tg.forbidden');
}

/** Called by Vercel Cron after each shift ends. */
telegramPublicRouter.get('/cron', async (req, res) => {
  requireCron(req);
  // The brigadiers are reminded of the tabel, and the warehouse manager is asked to approve what the shift produced.
  // A shift report still missing after the administrator's delay is chased too.
  const [reminder, approvals, late] = await Promise.all([remindUnmarkedAttendance(), sendPendingApprovals(), checkLateShifts()]);
  ok(res, { ...reminder, approvals, late });
});

/** Called by Vercel Cron every few minutes: a shift report still missing after the administrator's delay is chased. */
telegramPublicRouter.get('/late', async (req, res) => {
  requireCron(req);
  ok(res, await checkLateShifts());
});

/** Called by Vercel Cron once a day: the encrypted database backup goes to the superadmin's Telegram. */
telegramPublicRouter.get('/backup', async (req, res) => {
  requireCron(req);
  ok(res, await runBackup());
});

/** Called by Vercel Cron every morning: the summary of the day before goes to the administrators. */
telegramPublicRouter.get('/summary', async (req, res) => {
  requireCron(req);
  // The text summary first, then the Excel workbooks (the month's one only on the first day of a month).
  const summary = await sendDailySummary();
  ok(res, { ...summary, reports: await sendScheduledReports() });
});

export const telegramRouter = Router();

/** The superadmin's own test: sends yesterday's summary right now, even if it was already sent. */
telegramRouter.post('/summary', requirePerm('telegramAdmin', 'update'), async (req, res) => {
  const result = await sendDailySummary(new Date(), true);
  const reports = await sendScheduledReports(new Date(), true);
  await audit(currentUser(req), 'test', 'summary', { date: result.date });
  ok(res, { ...result, reports });
});

telegramRouter.get('/status', async (req, res) => {
  const user = currentUser(req);
  const enabled = telegramEnabled();
  const [row, username, webhook] = await Promise.all([
    User.findById(user.id).select('telegramChatId').lean(),
    enabled ? botUsername() : null,
    enabled && can(user, 'telegramAdmin', 'update') ? webhookUrl() : null,
  ]);
  ok(res, { enabled, username, linked: Boolean(row?.telegramChatId), webhook });
});

telegramRouter.post('/link', async (req, res) => {
  requireBot();
  ok(res, { url: await inviteLink('user', currentUser(req).id) });
});

telegramRouter.delete('/link', async (req, res) => {
  await User.updateOne({ _id: currentUser(req).id }, { $set: { telegramChatId: null } });
  ok(res, {});
});

/** Tells Telegram where to post updates; run once after the token is set (and again if the address changes). */
telegramRouter.post('/webhook/register', requirePerm('telegramAdmin', 'update'), async (req, res) => {
  requireBot();
  const url = `${req.protocol}://${req.get('host')}/api/telegram/webhook`;
  const reply = await registerWebhook(url);
  if (!reply.ok) throw new AppError('VALIDATION', reply.description ?? 'Webhook ulanmadi');
  await audit(currentUser(req), 'update', 'telegram-webhook', { url });
  ok(res, { url });
});

/** Superadmin's bot check: token, webhook, a test message to the own chat and the cron secret. */
telegramRouter.post('/test', requirePerm('telegramAdmin', 'update'), async (req, res) => {
  const user = currentUser(req);
  const row = await User.findById(user.id).select('telegramChatId').lean();
  const checks = await testBot(row?.telegramChatId || null, req.get('host') ?? '');
  const allOk = checks.every((c) => c.ok);
  await audit(user, 'test', 'telegram', { ok: allOk });
  ok(res, { ok: allOk, checks });
});

/** A worker of a brigade the signed-in user may edit (its own brigadier, or the superadmin). */
async function writableWorker(req: Request) {
  const worker = await AttendanceWorker.findById(parse(objectIdSchema, req.params.id));
  if (!worker) throw notFound('Xodim', 'srv.nf.worker');
  assertCanWrite(currentUser(req), worker.brigade);
  return worker;
}

/** The invite link the brigadier hands to a worker; opening it joins the worker's Telegram to the brigade's bot. */
telegramRouter.post('/workers/:id/link', async (req, res) => {
  requireBot();
  const worker = await writableWorker(req);
  ok(res, { url: await inviteLink('worker', String(worker._id)) });
});

telegramRouter.delete('/workers/:id/link', async (req, res) => {
  const worker = await writableWorker(req);
  worker.telegramChatId = null;
  await worker.save();
  ok(res, {});
});

const notifyBody = z.object({ brigade: brigadeNumberSchema, text: z.string().trim().min(1, 'Xabar matnini yozing').max(MAX_MESSAGE_CHARS) });

telegramRouter.post('/notify', async (req, res) => {
  requireBot();
  const user = currentUser(req);
  const body = parse(notifyBody, req.body);
  assertCanWrite(user, body.brigade);
  await consumeLimit(`notify:${user.id}`, NOTIFY_LIMIT, NOTIFY_WINDOW_MS);
  const result = await notifyWorkers(body.brigade, body.text, user.fullName);
  await audit(user, 'notify', 'telegram', { brigade: body.brigade, sent: result.sent, failed: result.failed });
  ok(res, result);
});
