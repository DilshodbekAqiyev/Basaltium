// Tells the administrators about every change made in the system: an in-app notification for each of them and,
// where the administrator has linked Telegram, a message to the chat. Called from audit(), so every audited change is covered.
import type { Actor } from '../lib/auth.js';
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { pushToUsers } from './push.js';
import { sendDocument, sendMessage } from './telegram.js';

/** Reading or signing in changes nothing: these audit actions are not announced. */
const SILENT_ACTIONS = new Set(['export', 'login', 'test', 'notify']);

/** A slow Telegram never holds the request that caused the change for longer than this. */
const TELEGRAM_WAIT_MS = 3_000;

const ENTITY_LABEL: Record<string, string> = {
  sale: 'Sotuv',
  product: 'Mahsulot',
  raw_material: 'Xom ashyo',
  receipt: 'Xom ashyo kirimi',
  shift_report: 'Smena hisoboti',
  warehouse: "Ombor ma'lumoti",
  period: 'Oy',
  openings: "Boshlang'ich qoldiq",
  'spare-item': 'Ehtiyot qism',
  'spare-move': 'Ehtiyot qism harakati',
  attendance: 'Tabel',
  'attendance-worker': 'Xodim',
  'attendance-pay': 'Oylik hisob',
  user: 'Foydalanuvchi',
  settings: 'Sozlamalar',
  schedule: 'Smena jadvali',
  translation: 'Tarjima',
  'telegram-webhook': 'Telegram bot',
  shift_approval: 'Smena hisobotini tasdiqlash',
  features: 'Tizim funksiyalari',
  alerts: 'Ogohlantirish sozlamalari',
  plan: 'Ishlab chiqarish rejasi',
  downtime: "To'xtab qolish",
  scrap: 'Brak',
  debts: "Mijoz to'lovi",
};

const ACTION_LABEL: Record<string, string> = {
  create: "qo'shildi",
  update: "o'zgartirildi",
  update_norms: "me'yorlari o'zgartirildi",
  save: 'saqlandi',
  delete: "o'chirildi",
  cancel: 'bekor qilindi',
  deactivate: "o'chirib qo'yildi",
  promote: "asosiy mahsulotga o'tkazildi",
  reorder: "tartibi o'zgartirildi",
  generate: 'tuzildi',
  lock: 'yopildi',
  unlock: 'qayta ochildi',
  reset: 'asl holiga qaytarildi',
  password_change: "paroli o'zgartirildi",
  approve: 'tasdiqlandi',
  reject: 'rad etildi',
};

const SHIFT_LABEL: Record<string, string> = { day: 'kunduzgi', night: 'tungi' };

export interface ChangeNotice {
  title: string;
  body: string;
}

type Details = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

/** The part of the details a person recognises the record by (a number, a name, a date); empty when there is none. */
function subject(entity: string, details: Details): string {
  const brigade = text(details.brigade) ? `${text(details.brigade)}-brigada` : '';
  const period = text(details.year) && text(details.month) ? `${text(details.year)}-${text(details.month).padStart(2, '0')}` : '';
  const changes = (typeof details.changes === 'object' && details.changes !== null ? details.changes : {}) as Details;
  const parts: string[] = [];
  switch (entity) {
    case 'sale': {
      const lines = Array.isArray(details.lines) ? (details.lines as { packs?: unknown }[]) : [];
      const packs = lines.reduce((sum, line) => sum + (typeof line.packs === 'number' ? line.packs : 0), 0);
      parts.push(text(details.number) ? `№${text(details.number)}` : '', text(details.customer), packs > 0 ? `${packs} pachka` : '');
      break;
    }
    case 'receipt':
      parts.push(text(details.supplier), text(details.acceptedQty) ? `${text(details.acceptedQty)} kg` : '', text(details.date));
      break;
    case 'shift_report':
      parts.push(text(details.date), SHIFT_LABEL[text(details.shift)] ?? '', brigade);
      break;
    case 'attendance':
      parts.push(brigade, text(details.cells) ? `${text(details.cells)} ta katak` : '');
      break;
    case 'attendance-worker':
      parts.push(text(details.fullName) || text(changes.fullName), brigade);
      break;
    case 'attendance-pay':
      parts.push(brigade, period);
      break;
    case 'spare-move':
      parts.push(text(details.kind), text(details.qty), text(details.date));
      break;
    case 'user':
      parts.push(text(details.username));
      break;
    case 'warehouse':
      parts.push(text(details.date));
      break;
    case 'shift_approval':
      parts.push(text(details.date), SHIFT_LABEL[text(details.shift)] ?? '', brigade, text(details.packs) ? `${text(details.packs)} pachka` : '');
      break;
    case 'period':
    case 'openings':
    case 'schedule':
      parts.push(period);
      break;
    default:
      parts.push(text(details.name) || text(changes.name));
  }
  return parts.filter(Boolean).join(' · ');
}

/** The notice for one audited change, or null for actions that change nothing (export, sign-in, tests). */
export function describeChange(actor: string, action: string, entity: string, details: object = {}): ChangeNotice | null {
  if (SILENT_ACTIONS.has(action)) return null;
  const what = ENTITY_LABEL[entity] ?? entity;
  const verb = ACTION_LABEL[action] ?? action;
  const detail = subject(entity, details as Details);
  return { title: `${what} ${verb}`, body: [actor, detail].filter(Boolean).join(': ') };
}

/** unref: a pending timer alone must not keep a finished process (or a test run) alive. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms).unref());

export interface AdminNotice extends ChangeNotice {
  /** What kind of notice it is, e.g. the audit action or "summary". */
  action: string;
  entity: string;
  /** Username shown as the author; empty for notices the system makes by itself. */
  actor?: string;
  /** The administrator who caused the notice and so is left out of it. */
  exceptUserId?: string;
  /** Text for Telegram when it should differ from title and body (a long summary has its own layout). */
  telegramText?: string;
}

/** A person a notice goes to: the id and, where the person has linked Telegram, the chat. */
export interface Recipient {
  _id: unknown;
  telegramChatId?: string | null;
}

/** Delivers one notice to the given people: in the app, in Telegram where linked, and as a phone push. */
export async function deliverToRecipients(recipients: readonly Recipient[], notice: AdminNotice): Promise<void> {
  if (recipients.length === 0) return;

  await Notification.insertMany(
    recipients.map((person) => ({ recipient: person._id, title: notice.title, body: notice.body, action: notice.action, entity: notice.entity, actor: notice.actor ?? '' })),
  );
  const message = notice.telegramText ?? `🔔 ${notice.title}\n${notice.body}`;
  const chats = recipients.map((a) => a.telegramChatId).filter((chat): chat is string => typeof chat === 'string' && chat !== '');
  await Promise.race([
    Promise.all([...chats.map((chat) => sendMessage(chat, message)), pushToUsers(recipients.map((a) => String(a._id)), notice.title, notice.body)]),
    wait(TELEGRAM_WAIT_MS),
  ]);
}

/** Delivers one notice to every active administrator. */
export async function deliverToAdmins(notice: AdminNotice): Promise<void> {
  const admins = await User.find({ role: 'superadmin', active: true, ...(notice.exceptUserId ? { _id: { $ne: notice.exceptUserId } } : {}) })
    .select('telegramChatId')
    .lean();
  await deliverToRecipients(admins, notice);
}

/** Sends a file (a daily or monthly workbook) to the Telegram of every active administrator; returns how many received it. */
export async function deliverFileToAdmins(fileName: string, data: Buffer, caption: string): Promise<number> {
  const admins = await User.find({ role: 'superadmin', active: true }).select('telegramChatId').lean();
  const chats = admins.map((a) => a.telegramChatId).filter((chat): chat is string => typeof chat === 'string' && chat !== '');
  return (await Promise.all(chats.map((chat) => sendDocument(chat, fileName, data, caption)))).filter(Boolean).length;
}

/** Notifies every other active administrator; the person who made the change already knows about it. */
export async function notifyAdmins(actor: Actor | null, action: string, entity: string, details: object = {}): Promise<void> {
  const notice = describeChange(actor?.fullName || actor?.username || 'Tizim', action, entity, details);
  if (!notice) return;
  await deliverToAdmins({ ...notice, action, entity, actor: actor?.username ?? '', exceptUserId: actor?.id });
}
