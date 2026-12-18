// Telegram bot: one-time link codes, the webhook's command handling, shift reminders for brigadiers
// and messages from a brigadier to the workers of the own brigade.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { addDays, currentShift, type ShiftRef } from '../domain/time.js';
import { AppError } from '../lib/http.js';
import { AttendanceMark, AttendanceWorker } from '../models/Attendance.js';
import { ShiftAssignment } from '../models/Period.js';
import { ReminderLog, TelegramToken, type TelegramTokenKind } from '../models/Telegram.js';
import { User } from '../models/User.js';

const API = 'https://api.telegram.org';
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_MESSAGE_LENGTH = 4_000;
const MAX_CAPTION_LENGTH = 1_000;
const UPLOAD_TIMEOUT_MS = 40_000;
/** Telegram allows about 30 messages a second; a brigade has far fewer people. */
const SEND_BATCH = 20;

/** How long a link stays valid: a profile link or a login wait is short, a worker invite is handed over by a person. */
const TOKEN_TTL_MS: Record<TelegramTokenKind, number> = { user: 15 * 60_000, login: 5 * 60_000, worker: 7 * 86_400_000 };
const PAYLOAD_PREFIX: Record<TelegramTokenKind, string> = { user: 'u_', worker: 'w_', login: 'l_' };
const SHIFT_LABEL: Record<ShiftRef['shift'], string> = { day: 'kunduzgi', night: 'tungi' };

const WELCOME =
  "Salom! Bu Basaltium tizimining boti.\nTizimga ulanish uchun saytdagi Profil sahifasidan (yoki brigadiringiz bergan) havolani oching.\n/id — chat raqami, /stop — ulanishni o'chirish.";
const NOT_LINKED = 'Bu Telegram hech bir hisobga ulanmagan. Avval login va parol bilan kirib, Profil sahifasidan Telegramni ulang.';
const EXPIRED = 'Havola eskirgan yoki ishlatilgan. Saytda yangisini oling.';

interface TelegramReply<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

export const telegramEnabled = (): boolean => Boolean(config.telegram.botToken);

async function callApi<T>(method: string, body: object): Promise<TelegramReply<T>> {
  const token = config.telegram.botToken;
  if (!token) return { ok: false, description: 'Telegram bot sozlanmagan' };
  try {
    const res = await fetch(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return (await res.json()) as TelegramReply<T>;
  } catch (error) {
    return { ok: false, description: error instanceof Error ? error.message : 'Tarmoq xatosi' };
  }
}

/** Plain text on purpose: names and numbers never need escaping. */
export async function sendMessage(chatId: string, text: string): Promise<boolean> {
  const reply = await callApi('sendMessage', { chat_id: chatId, text: text.slice(0, MAX_MESSAGE_LENGTH), disable_web_page_preview: true });
  return reply.ok;
}

export interface InlineButton {
  text: string;
  /** Sent back to the webhook when pressed; Telegram allows at most 64 bytes. */
  data: string;
}

/** A message with buttons under it (one row); returns the message id, or null when it was not delivered. */
export async function sendMessageWithButtons(chatId: string, text: string, buttons: InlineButton[]): Promise<number | null> {
  const reply = await callApi<{ message_id?: number }>('sendMessage', {
    chat_id: chatId,
    text: text.slice(0, MAX_MESSAGE_LENGTH),
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: [buttons.map((b) => ({ text: b.text, callback_data: b.data }))] },
  });
  return reply.ok ? (reply.result?.message_id ?? 0) : null;
}

/** Replaces the text of an earlier message and takes its buttons away, so a decided question cannot be answered twice. */
export async function editMessageText(chatId: string, messageId: number, text: string): Promise<boolean> {
  const reply = await callApi('editMessageText', { chat_id: chatId, message_id: messageId, text: text.slice(0, MAX_MESSAGE_LENGTH), reply_markup: { inline_keyboard: [] } });
  return reply.ok;
}

/** Uploads a file (multipart, so it cannot go through callApi); a larger timeout than text because the file can be megabytes. */
export async function sendDocument(chatId: string, filename: string, data: Buffer, caption: string): Promise<boolean> {
  const token = config.telegram.botToken;
  if (!token) return false;
  const form = new FormData();
  form.set('chat_id', chatId);
  form.set('caption', caption.slice(0, MAX_CAPTION_LENGTH));
  form.set('document', new Blob([new Uint8Array(data)]), filename);
  try {
    const res = await fetch(`${API}/bot${token}/sendDocument`, { method: 'POST', body: form, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
    return ((await res.json()) as TelegramReply<unknown>).ok;
  } catch {
    return false;
  }
}

let cachedUsername: string | undefined;

export async function botUsername(): Promise<string | null> {
  if (config.telegram.botUsername) return config.telegram.botUsername;
  if (!cachedUsername) cachedUsername = (await callApi<{ username?: string }>('getMe', {})).result?.username;
  return cachedUsername ?? null;
}

/** Telegram echoes this value in a header of every webhook call; derived from the JWT secret so no extra setting is needed. */
const webhookSecret = (): string => createHash('sha256').update(`telegram-webhook:${config.jwtSecret}`).digest('hex');

export function isWebhookSecret(header: unknown): boolean {
  if (typeof header !== 'string') return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(webhookSecret());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function registerWebhook(url: string): Promise<TelegramReply<boolean>> {
  return callApi<boolean>('setWebhook', { url, secret_token: webhookSecret(), allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
}

export async function webhookUrl(): Promise<string | null> {
  const info = await callApi<{ url?: string }>('getWebhookInfo', {});
  return info.result?.url || null;
}

export interface BotCheck {
  id: 'token' | 'webhook' | 'message' | 'cron';
  title: string;
  ok: boolean;
  detail: string;
}

/** A delivery error older than this is stale: Telegram keeps the last error until the next successful delivery. */
const STALE_WEBHOOK_ERROR_MS = 60 * 60_000;

/**
 * Diagnoses the bot end to end for the superadmin: the token works, Telegram posts updates to this site without errors,
 * a message reaches the superadmin's linked chat and the cron secret is set (reminders and backups depend on it).
 */
export async function testBot(chatId: string | null, host: string, now: Date = new Date()): Promise<BotCheck[]> {
  if (!telegramEnabled()) {
    return [{ id: 'token', title: 'Bot tokeni', ok: false, detail: "TELEGRAM_BOT_TOKEN o'rnatilmagan" }];
  }
  const me = await callApi<{ username?: string }>('getMe', {});
  const token: BotCheck = me.ok
    ? { id: 'token', title: 'Bot tokeni', ok: true, detail: `@${me.result?.username ?? '?'} ishlayapti` }
    : { id: 'token', title: 'Bot tokeni', ok: false, detail: me.description ?? 'Telegram javob bermadi' };
  if (!me.ok) return [token];

  const info = await callApi<{ url?: string; pending_update_count?: number; last_error_date?: number; last_error_message?: string }>('getWebhookInfo', {});
  const hook = info.result;
  let webhook: BotCheck;
  if (!info.ok) webhook = { id: 'webhook', title: 'Webhook', ok: false, detail: info.description ?? 'Webhook holati olinmadi' };
  else if (!hook?.url) webhook = { id: 'webhook', title: 'Webhook', ok: false, detail: "Bot saytga ulanmagan: «Botni saytga ulash» tugmasini bosing" };
  else if (new URL(hook.url).host !== host) webhook = { id: 'webhook', title: 'Webhook', ok: false, detail: `Bot boshqa manzilga ulangan: ${hook.url}` };
  else if (hook.last_error_message && now.getTime() - (hook.last_error_date ?? 0) * 1000 < STALE_WEBHOOK_ERROR_MS) {
    webhook = { id: 'webhook', title: 'Webhook', ok: false, detail: `Telegram saytga yubora olmayapti: ${hook.last_error_message}` };
  } else {
    webhook = { id: 'webhook', title: 'Webhook', ok: true, detail: `Ulangan, navbatda ${hook.pending_update_count ?? 0} ta xabar` };
  }

  let message: BotCheck;
  if (!chatId) {
    message = { id: 'message', title: 'Xabar yuborish', ok: false, detail: "Telegram profilga ulanmagan: avval «Telegramni ulash» tugmasini bosing" };
  } else {
    const sent = await callApi('sendMessage', { chat_id: chatId, text: '✅ Basaltium: test xabari. Bot ishlayapti.' });
    message = sent.ok
      ? { id: 'message', title: 'Xabar yuborish', ok: true, detail: "Test xabari Telegram'ingizga yuborildi" }
      : { id: 'message', title: 'Xabar yuborish', ok: false, detail: sent.description ?? 'Xabar yuborilmadi' };
  }

  const cron: BotCheck = config.cronSecret
    ? { id: 'cron', title: 'Cron (eslatma va zaxira)', ok: true, detail: "CRON_SECRET o'rnatilgan" }
    : { id: 'cron', title: 'Cron (eslatma va zaxira)', ok: false, detail: "CRON_SECRET o'rnatilmagan: tabel eslatmasi va zaxira nusxa ishlamaydi" };
  return [token, webhook, message, cron];
}

const digest = (token: string): string => createHash('sha256').update(token).digest('hex');

async function createToken(kind: TelegramTokenKind, ref: string | null, info = ''): Promise<string> {
  const token = randomBytes(24).toString('base64url');
  await TelegramToken.create({ hash: digest(token), kind, ref, info, expiresAt: new Date(Date.now() + TOKEN_TTL_MS[kind]) });
  return token;
}

async function requireUsername(): Promise<string> {
  const username = await botUsername();
  if (!username) throw new AppError('VALIDATION', 'Telegram bot sozlanmagan').withKey('srv.tg.notConfigured');
  return username;
}

/** The t.me link that carries a fresh one-time code of the given kind. */
export async function inviteLink(kind: TelegramTokenKind, ref: string | null): Promise<string> {
  const username = await requireUsername();
  return `https://t.me/${username}?start=${PAYLOAD_PREFIX[kind]}${await createToken(kind, ref)}`;
}

const consumeToken = (kind: TelegramTokenKind, token: string) =>
  TelegramToken.findOneAndDelete({ hash: digest(token), kind, expiresAt: { $gt: new Date() } }).lean();

async function linkUser(chat: string, token: string): Promise<void> {
  const row = await consumeToken('user', token);
  if (!row?.ref) return void (await sendMessage(chat, EXPIRED));
  await User.updateMany({ telegramChatId: chat }, { $set: { telegramChatId: null } });
  const user = await User.findOneAndUpdate({ _id: row.ref, active: true }, { $set: { telegramChatId: chat } }, { returnDocument: 'after' }).lean();
  if (!user) return void (await sendMessage(chat, EXPIRED));
  await sendMessage(chat, `✅ ${user.fullName}, hisobingiz Telegram'ga ulandi.\nSmena tugagach tabel eslatmalari va saytga kirish shu yerga keladi.`);
}

async function linkWorker(chat: string, token: string): Promise<void> {
  const row = await consumeToken('worker', token);
  if (!row?.ref) return void (await sendMessage(chat, EXPIRED));
  await AttendanceWorker.updateMany({ telegramChatId: chat }, { $set: { telegramChatId: null } });
  const worker = await AttendanceWorker.findOneAndUpdate({ _id: row.ref, active: true }, { $set: { telegramChatId: chat } }, { returnDocument: 'after' }).lean();
  if (!worker) return void (await sendMessage(chat, EXPIRED));
  await sendMessage(chat, `✅ ${worker.fullName}, siz ${worker.brigade}-brigadaga ulandingiz.\nBrigadiringiz yuboradigan xabarlar shu yerga keladi.`);
}

const CALLBACK_YES = 'y_';
const CALLBACK_NO = 'n_';
/** The warehouse manager's buttons under a shift report: approve and reject (see services/shiftApproval.ts). */
export const APPROVE_PREFIX = 'sa_';
export const REJECT_PREFIX = 'sr_';
const isApprovalCallback = (data: string): boolean => data.startsWith(APPROVE_PREFIX) || data.startsWith(REJECT_PREFIX);
const LOGIN_FILTER = (token: string) => ({ hash: digest(token), kind: 'login' as const, userId: null, expiresAt: { $gt: new Date() } });

/**
 * Someone opened a login link. A link can be forwarded to a stranger, so the chat is asked to confirm it first,
 * with the IP and device of the browser that asked: only the person who started the login should say yes.
 */
async function askLoginConfirmation(chat: string, token: string): Promise<void> {
  const user = await User.findOne({ telegramChatId: chat, active: true }).lean();
  if (!user) return void (await sendMessage(chat, NOT_LINKED));
  const row = await TelegramToken.findOne(LOGIN_FILTER(token)).lean();
  if (!row) return void (await sendMessage(chat, EXPIRED));
  await callApi('sendMessage', {
    chat_id: chat,
    text: `🔐 Saytga kirish so'rovi\n${user.fullName}, hisobingizga kirishga urinish bor.\n${row.info || "Qurilma ma'lum emas"}\n\nBu siz boshlagan kirishmi?`,
    reply_markup: {
      inline_keyboard: [[{ text: '✅ Ha, men kiryapman', callback_data: `${CALLBACK_YES}${token}` }, { text: "❌ Yo'q", callback_data: `${CALLBACK_NO}${token}` }]],
    },
  });
}

async function answerLogin(chat: string, data: string): Promise<void> {
  const token = data.slice(2);
  if (data.startsWith(CALLBACK_NO)) {
    await TelegramToken.deleteOne(LOGIN_FILTER(token));
    return void (await sendMessage(chat, "Kirish bekor qilindi. Agar bu siz bo'lmasangiz, parolingizni o'zgartiring."));
  }
  const user = await User.findOne({ telegramChatId: chat, active: true }).lean();
  if (!user) return void (await sendMessage(chat, NOT_LINKED));
  const claimed = await TelegramToken.updateOne(LOGIN_FILTER(token), { $set: { userId: user._id } });
  await sendMessage(chat, claimed.modifiedCount > 0 ? `✅ ${user.fullName}, kirish tasdiqlandi. Brauzerga qayting.` : EXPIRED);
}

async function unlink(chat: string): Promise<void> {
  await Promise.all([
    User.updateMany({ telegramChatId: chat }, { $set: { telegramChatId: null } }),
    AttendanceWorker.updateMany({ telegramChatId: chat }, { $set: { telegramChatId: null } }),
  ]);
  await sendMessage(chat, "Telegram ulanishi o'chirildi. Endi xabar kelmaydi.");
}

interface Chat {
  id?: unknown;
  type?: unknown;
}

interface Update {
  message?: { text?: unknown; chat?: Chat };
  callback_query?: { id?: unknown; data?: unknown; message?: { chat?: Chat; message_id?: unknown } };
}

const privateChatId = (chat: Chat | undefined): string | null =>
  chat?.type === 'private' && (typeof chat.id === 'number' || typeof chat.id === 'string') ? String(chat.id) : null;

/** Handles one update posted by Telegram: only private chats, text commands and the login confirmation buttons. */
export async function handleUpdate(update: unknown): Promise<void> {
  const { message, callback_query: callback } = (update as Update | null) ?? {};
  if (callback) {
    const chat = privateChatId(callback.message?.chat);
    if (typeof callback.id === 'string') await callApi('answerCallbackQuery', { callback_query_id: callback.id });
    if (!chat || typeof callback.data !== 'string') return;
    if (isApprovalCallback(callback.data)) {
      // Loaded here, not at the top: the approval service itself sends through this module.
      const { answerApproval } = await import('./shiftApproval.js');
      const messageId = typeof callback.message?.message_id === 'number' ? callback.message.message_id : null;
      return answerApproval(chat, messageId, callback.data);
    }
    await answerLogin(chat, callback.data);
    return;
  }
  const chat = privateChatId(message?.chat);
  if (!chat || typeof message?.text !== 'string') return;
  const [command = '', payload = ''] = message.text.trim().split(/\s+/);
  switch (command.split('@')[0].toLowerCase()) {
    case '/start': {
      const token = payload.slice(2);
      if (token && payload.startsWith(PAYLOAD_PREFIX.user)) return linkUser(chat, token);
      if (token && payload.startsWith(PAYLOAD_PREFIX.worker)) return linkWorker(chat, token);
      if (token && payload.startsWith(PAYLOAD_PREFIX.login)) return askLoginConfirmation(chat, token);
      return void (await sendMessage(chat, WELCOME));
    }
    case '/stop':
      return unlink(chat);
    case '/id':
      return void (await sendMessage(chat, `Chat ID: ${chat}`));
    default:
      return void (await sendMessage(chat, WELCOME));
  }
}

export type LoginPoll = { status: 'pending' } | { status: 'expired' } | { status: 'done'; userId: string };

/** Outstanding login codes are capped so the public start endpoint cannot be used to fill the database. */
const MAX_PENDING_LOGINS = 500;

/** `info` (IP and device of the asking browser) is shown in Telegram when the login is confirmed. */
export async function startLogin(info: string): Promise<{ token: string; url: string }> {
  const username = await requireUsername();
  if ((await TelegramToken.countDocuments({ kind: 'login' })) >= MAX_PENDING_LOGINS) {
    throw new AppError('RATE_LIMITED', "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring").withKey('srv.tg.rateLimited');
  }
  const token = await createToken('login', null, info.slice(0, 200));
  return { token, url: `https://t.me/${username}?start=${PAYLOAD_PREFIX.login}${token}` };
}

/** The browser that started a Telegram login asks whether the chat has confirmed it. A confirmed code works once. */
export async function pollLogin(token: string): Promise<LoginPoll> {
  const row = await TelegramToken.findOne({ hash: digest(token), kind: 'login', expiresAt: { $gt: new Date() } }).lean();
  if (!row) return { status: 'expired' };
  if (!row.userId) return { status: 'pending' };
  const claimed = await TelegramToken.findOneAndDelete({ _id: row._id, userId: { $ne: null } }).lean();
  return claimed?.userId ? { status: 'done', userId: String(claimed.userId) } : { status: 'expired' };
}

/** The shift that ended last: the day shift while the night one runs, the previous night shift while the day one runs. */
export function lastEndedShift(now: Date): ShiftRef {
  const running = currentShift(now, config.timeZone);
  return running.shift === 'night' ? { date: running.date, shift: 'day' } : { date: addDays(running.date, -1), shift: 'night' };
}

export interface ReminderResult {
  shift: ShiftRef;
  brigade: number | null;
  unmarked: number;
  sent: number;
  skipped: 'disabled' | 'no-assignment' | 'duplicate' | 'all-marked' | null;
}

/** Tells the brigadiers of the brigade that worked the last ended shift how many workers are still unmarked in the tabel. */
export async function remindUnmarkedAttendance(now: Date = new Date()): Promise<ReminderResult> {
  const shift = lastEndedShift(now);
  const result: ReminderResult = { shift, brigade: null, unmarked: 0, sent: 0, skipped: null };
  if (!telegramEnabled()) return { ...result, skipped: 'disabled' };
  const assignment = await ShiftAssignment.findOne(shift).lean();
  if (!assignment) return { ...result, skipped: 'no-assignment' };
  const brigade = assignment.brigade;

  // Claim the shift first: a second cron run (or a retry) must not send the same reminder again.
  const key = `${shift.date}|${shift.shift}|${brigade}`;
  const claim = await ReminderLog.updateOne({ key }, { $setOnInsert: { key } }, { upsert: true });
  if (claim.upsertedCount === 0) return { ...result, brigade, skipped: 'duplicate' };

  const [workers, marked] = await Promise.all([
    AttendanceWorker.find({ brigade, active: true }).select('_id').lean(),
    AttendanceMark.distinct('worker', { brigade, date: shift.date }),
  ]);
  const done = new Set(marked.map(String));
  const unmarked = workers.filter((w) => !done.has(String(w._id))).length;
  if (unmarked === 0) return { ...result, brigade, skipped: 'all-marked' };

  const brigadiers = await User.find({ role: 'brigadier', brigade, active: true, telegramChatId: { $type: 'string' } }).lean();
  const link = config.appUrl ? `\n\n${config.appUrl}/attendance` : '';
  const text = `📋 Tabel eslatmasi\n${brigade}-brigada, ${shift.date} ${SHIFT_LABEL[shift.shift]} smena tugadi.\nTabelda belgilanmagan xodimlar: ${unmarked} ta.${link}`;
  const sent = (await Promise.all(brigadiers.map((u) => sendMessage(String(u.telegramChatId), text)))).filter(Boolean).length;
  return { ...result, brigade, unmarked, sent };
}

export interface NotifyResult {
  total: number;
  linked: number;
  sent: number;
  failed: number;
}

/** A brigadier's message to every worker of the brigade who has joined the bot. */
export async function notifyWorkers(brigade: number, text: string, sender: string): Promise<NotifyResult> {
  const workers = await AttendanceWorker.find({ brigade, active: true }).select('telegramChatId').lean();
  const chats = workers.map((w) => w.telegramChatId).filter((c): c is string => typeof c === 'string' && c !== '');
  const body = `${text.trim()}\n\n— ${brigade}-brigada, ${sender}`;
  let sent = 0;
  for (let i = 0; i < chats.length; i += SEND_BATCH) {
    const results = await Promise.all(chats.slice(i, i + SEND_BATCH).map((chat) => sendMessage(chat, body)));
    sent += results.filter(Boolean).length;
  }
  return { total: workers.length, linked: chats.length, sent, failed: chats.length - sent };
}
