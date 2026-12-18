// The warehouse manager approves what a brigade produced in a shift. Until he does, those packs stay out of the finished-goods
// stock and the monthly report, so the figures of the system and the packs really lying in the warehouse cannot drift apart.
// The request goes to his Telegram (with Approve / Reject buttons) when the shift ends; the web page lists the same requests.
import { createHash } from 'node:crypto';
import { config } from '../config.js';
import { can } from '../domain/permissionRegistry.js';
import { currentShift, isShiftAfter, parseIsoDate } from '../domain/time.js';
import { isCoreBrigade, type Role, type Shift } from '../domain/types.js';
import type { Actor } from '../lib/auth.js';
import { AppError } from '../lib/http.js';
import { Entry } from '../models/Entry.js';
import { ShiftApproval, type ApprovalStatus } from '../models/ShiftApproval.js';
import { User } from '../models/User.js';
import { audit } from './audit.js';
import { listProducts } from './catalog.js';
import { getFeatures } from './features.js';
import { tonsPerPack } from './insights.js';
import { grantsForUser } from './permissionStore.js';
import { pushToUsers } from './push.js';
import { isMonthLocked } from './reports.js';
import { APPROVE_PREFIX, REJECT_PREFIX, editMessageText, sendMessage, sendMessageWithButtons, telegramEnabled } from './telegram.js';

export interface ApprovalRef {
  date: string;
  shift: Shift;
  brigade: number;
}

export interface ApprovalLine {
  product: string;
  name: string;
  packs: number;
}

export interface ApprovalView extends ApprovalRef {
  id: string;
  status: ApprovalStatus;
  digest: string;
  lines: ApprovalLine[];
  packs: number;
  tons: number;
  brigadiers: string[];
  decidedAt: string | null;
  decidedByName: string;
  note: string;
}

const SHIFT_LABEL: Record<Shift, string> = { day: 'kunduzgi', night: 'tungi' };
const DIGEST_IN_BUTTON = 8;
/** How many requests the list returns at most (the newest first). */
const LIST_LIMIT = 60;
/** A shift that ended longer ago than this is no longer chased by the cron: the web page still shows it. */
const CHASE_DAYS = 5;

const displayDate = (iso: string): string => iso.split('-').reverse().join('.');
const fmt = (value: number, digits = 0): string => value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).replace(/,/g, ' ');
const refOf = (doc: ApprovalRef): ApprovalRef => ({ date: doc.date, shift: doc.shift, brigade: doc.brigade });

/** Identifies the packs of a shift: any change of an item or a quantity changes it. */
export function digestOf(quantities: readonly { item: unknown; qty: number }[]): string {
  const parts = quantities.map((q) => `${String(q.item)}:${q.qty}`).sort();
  return createHash('sha1').update(parts.join('|')).digest('hex');
}

async function packsOf(refs: readonly ApprovalRef[]): Promise<Map<string, { item: unknown; qty: number }[]>> {
  const byShift = new Map<string, { item: unknown; qty: number }[]>();
  if (refs.length === 0) return byShift;
  const entries = await Entry.find({ kind: 'product_out', $or: refs.map((r) => ({ date: r.date, shift: r.shift, brigade: r.brigade })) }).lean();
  for (const e of entries) {
    const key = `${e.date}|${e.shift}|${e.brigade}`;
    byShift.set(key, [...(byShift.get(key) ?? []), { item: e.item, qty: e.qty }]);
  }
  return byShift;
}

const keyOf = (ref: ApprovalRef): string => `${ref.date}|${ref.shift}|${ref.brigade}`;

/** The requests with what each one holds, ready for the page and for the Telegram text. */
async function viewsOf(docs: readonly (ApprovalRef & { _id: unknown; status: ApprovalStatus; digest?: string | null; decidedAt?: Date | null; decidedByName?: string | null; note?: string | null })[]): Promise<ApprovalView[]> {
  const [packs, products, brigadiers] = await Promise.all([
    packsOf(docs.map(refOf)),
    listProducts(),
    User.find({ role: 'brigadier', active: true }, { fullName: 1, brigade: 1 }).lean(),
  ]);
  const byProduct = new Map(products.map((p) => [p.id, p]));
  return docs.map((doc) => {
    const quantities = packs.get(keyOf(doc)) ?? [];
    const lines = quantities
      .map((q) => ({ product: String(q.item), name: byProduct.get(String(q.item))?.name ?? '?', packs: q.qty }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const tons = quantities.reduce((sum, q) => {
      const product = byProduct.get(String(q.item));
      return sum + (product ? q.qty * tonsPerPack(product) : 0);
    }, 0);
    return {
      id: String(doc._id),
      ...refOf(doc),
      status: doc.status,
      // The live figures decide: a request whose stored fingerprint no longer matches is shown (and sent) with the new one.
      digest: digestOf(quantities),
      lines,
      packs: lines.reduce((sum, l) => sum + l.packs, 0),
      tons,
      brigadiers: brigadiers.filter((b) => b.brigade === doc.brigade).map((b) => b.fullName),
      decidedAt: doc.decidedAt ? doc.decidedAt.toISOString() : null,
      decidedByName: doc.decidedByName ?? '',
      note: doc.note ?? '',
    };
  });
}

export async function listApprovals(filter: { status?: ApprovalStatus }): Promise<ApprovalView[]> {
  const docs = await ShiftApproval.find(filter.status ? { status: filter.status } : {}).sort({ date: -1, shift: -1, brigade: 1 }).limit(LIST_LIMIT).lean();
  return viewsOf(docs);
}

export async function pendingCount(): Promise<number> {
  if (!(await getFeatures()).shiftApproval) return 0;
  return ShiftApproval.countDocuments({ status: 'pending' });
}

const shiftEnded = (ref: ApprovalRef, now: Date): boolean => isShiftAfter(currentShift(now, config.timeZone), ref);

function requestText(view: ApprovalView): string {
  const who = view.brigadiers.length ? ` (${view.brigadiers.join(', ')})` : '';
  return [
    '📦 Smena hisoboti tasdiqlansin',
    `${displayDate(view.date)} · ${SHIFT_LABEL[view.shift]} smena · ${view.brigade}-brigada${who}`,
    '',
    ...view.lines.map((l) => `• ${l.name} — ${fmt(l.packs)} pachka`),
    '',
    `Jami: ${fmt(view.packs)} pachka · ${fmt(view.tons, 1)} t`,
    "Tasdiqlansa, ombor qoldig'i va oylik hisobotga qo'shiladi.",
  ].join('\n');
}

/** Everyone who may decide and has Telegram: the warehouse manager (by the permission grid) and the administrators. */
async function approvers(): Promise<{ id: string; chat: string }[]> {
  const users = await User.find({ active: true, telegramChatId: { $type: 'string' } }, { role: 1, permissions: 1, telegramChatId: 1 }).lean();
  const result: { id: string; chat: string }[] = [];
  for (const user of users) {
    const perms = await grantsForUser({ role: user.role as Role, permissions: user.permissions });
    if (can({ role: user.role as Role, perms }, 'shiftApproval', 'update') && user.telegramChatId) result.push({ id: String(user._id), chat: user.telegramChatId });
  }
  return result;
}

/** Sends one request to the approvers; claims it first so a repeated cron run or a double save does not ask twice. */
async function sendRequest(id: string, now: Date): Promise<number> {
  if (!telegramEnabled()) return 0;
  const claimed = await ShiftApproval.findOneAndUpdate({ _id: id, status: 'pending', sentAt: null }, { $set: { sentAt: now } }, { returnDocument: 'after' }).lean();
  if (!claimed) return 0;
  const [view] = await viewsOf([claimed]);
  if (view.lines.length === 0) {
    await ShiftApproval.deleteOne({ _id: id });
    return 0;
  }
  await ShiftApproval.updateOne({ _id: id }, { $set: { digest: view.digest } });
  const tag = view.digest.slice(0, DIGEST_IN_BUTTON);
  const buttons = [
    { text: '✅ Tasdiqlash', data: `${APPROVE_PREFIX}${id}_${tag}` },
    { text: '❌ Rad etish', data: `${REJECT_PREFIX}${id}_${tag}` },
  ];
  const text = requestText(view);
  const chats = await approvers();
  const sent = (await Promise.all(chats.map((c) => sendMessageWithButtons(c.chat, text, buttons)))).filter((m) => m !== null).length;
  // Nobody could be reached (no Telegram linked yet): the next cron run tries again.
  if (sent === 0) await ShiftApproval.updateOne({ _id: id, status: 'pending' }, { $set: { sentAt: null } });
  return sent;
}

/**
 * A brigadier saved a shift report. With the feature on, the packs of the shift wait for the warehouse manager: a new or changed
 * report becomes (again) a pending request, sent at once when the shift is already over, else at the end of the shift.
 */
export async function onShiftReportSaved(ref: ApprovalRef, now: Date = new Date()): Promise<void> {
  if (!isCoreBrigade(ref.brigade) || !(await getFeatures()).shiftApproval) return;
  const quantities = (await packsOf([ref])).get(keyOf(ref)) ?? [];
  if (quantities.length === 0) {
    await ShiftApproval.deleteOne(ref);
    return;
  }
  const digest = digestOf(quantities);
  const existing = await ShiftApproval.findOne(ref).lean();
  if (existing?.status === 'approved' && existing.digest === digest) return;
  if (existing?.status === 'pending' && existing.digest === digest) return;
  const saved = await ShiftApproval.findOneAndUpdate(
    ref,
    { $set: { status: 'pending', digest, sentAt: null, decidedAt: null, decidedBy: null, decidedByName: '', note: '' } },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  if (saved && shiftEnded(ref, now)) await sendRequest(String(saved._id), now);
}

/** Cron, after each shift: asks for every pending shift that has ended and whose request has not gone out yet. */
export async function sendPendingApprovals(now: Date = new Date()): Promise<{ asked: number }> {
  if (!telegramEnabled() || !(await getFeatures()).shiftApproval) return { asked: 0 };
  const docs = await ShiftApproval.find({ status: 'pending', sentAt: null }).lean();
  let asked = 0;
  for (const doc of docs) {
    const ref = refOf(doc);
    const { year, month, day } = parseIsoDate(ref.date);
    const ageDays = (now.getTime() - Date.UTC(year, month - 1, day)) / 86_400_000;
    if (!shiftEnded(ref, now) || ageDays > CHASE_DAYS) continue;
    if ((await sendRequest(String(doc._id), now)) > 0) asked += 1;
  }
  return { asked };
}

export type Decision = 'approved' | 'rejected';

/** Tells the brigade's brigadiers what was decided about their shift. */
async function tellBrigadiers(view: ApprovalView, decision: Decision, by: string, note: string): Promise<void> {
  const people = await User.find({ role: 'brigadier', brigade: view.brigade, active: true }, { telegramChatId: 1 }).lean();
  const head = decision === 'approved' ? '✅ Smena hisobotingiz tasdiqlandi' : '❌ Smena hisobotingiz rad etildi';
  const tail = decision === 'approved' ? `${fmt(view.packs)} pachka omborga qo'shildi.` : "Hisobotni tekshirib, qayta saqlang: tuzatilgani yana ombor mudiriga boradi.";
  const body = `${displayDate(view.date)} · ${SHIFT_LABEL[view.shift]} smena · ${view.brigade}-brigada\n${tail}${note ? `\nIzoh: ${note}` : ''}\n— ${by}`;
  const chats = people.map((p) => p.telegramChatId).filter((c): c is string => typeof c === 'string' && c !== '');
  await Promise.all([...chats.map((chat) => sendMessage(chat, `${head}\n${body}`)), pushToUsers(people.map((p) => String(p._id)), head, body)]);
}

/**
 * Records the warehouse manager's decision. `digest` is the fingerprint of the figures he was shown: when the brigadier changed the
 * report in the meantime the decision is refused, because it would approve packs nobody looked at.
 */
export async function decideApproval(id: string, actor: Actor, decision: Decision, digest: string, note = ''): Promise<ApprovalView> {
  const doc = await ShiftApproval.findById(id).lean();
  if (!doc) throw new AppError('NOT_FOUND', "Smena tasdig'i topilmadi").withKey('srv.approval.notFound');
  if (doc.status !== 'pending') throw new AppError('CONFLICT', "Bu hisobot allaqachon ko'rib chiqilgan").withKey('srv.approval.decided');
  const { year, month } = parseIsoDate(doc.date);
  if (await isMonthLocked(year, month)) throw new AppError('LOCKED', 'Oy yopilgan: tasdiqlab bo‘lmaydi').withKey('srv.approval.locked');
  const [view] = await viewsOf([doc]);
  if (!digest || !view.digest.startsWith(digest)) {
    throw new AppError('CONFLICT', "Hisobot o'zgargan: yangi so'rovni kuting yoki sahifani yangilang").withKey('srv.approval.changed');
  }
  const cleanNote = note.trim().slice(0, 300);
  const changed = await ShiftApproval.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: decision, digest: view.digest, decidedAt: new Date(), decidedBy: actor.id, decidedByName: actor.fullName, note: cleanNote } },
    { returnDocument: 'after' },
  ).lean();
  if (!changed) throw new AppError('CONFLICT', "Bu hisobot allaqachon ko'rib chiqilgan").withKey('srv.approval.decided');
  await audit(actor, decision === 'approved' ? 'approve' : 'reject', 'shift_approval', { date: doc.date, shift: doc.shift, brigade: doc.brigade, packs: view.packs, note: cleanNote });
  await tellBrigadiers(view, decision, actor.fullName, cleanNote).catch((err: unknown) => {
    process.stderr.write(`[approval] ${err instanceof Error ? err.message : String(err)}\n`);
  });
  return { ...view, status: decision, decidedAt: new Date().toISOString(), decidedByName: actor.fullName, note: cleanNote };
}

/** A button under a request was pressed in Telegram: only a linked person who may decide counts. */
export async function answerApproval(chat: string, messageId: number | null, data: string): Promise<void> {
  const approve = data.startsWith(APPROVE_PREFIX);
  const [id = '', digest = ''] = data.slice(approve ? APPROVE_PREFIX.length : REJECT_PREFIX.length).split('_');
  const user = await User.findOne({ telegramChatId: chat, active: true }).lean();
  const actor: Actor | null = user
    ? { id: String(user._id), username: user.username, fullName: user.fullName, role: user.role as Role, brigade: (user.brigade ?? null) as Actor['brigade'] }
    : null;
  const allowed = user && actor ? can({ role: actor.role, perms: await grantsForUser(user) }, 'shiftApproval', 'update') : false;
  if (!actor || !allowed) return void (await sendMessage(chat, "Bu amal uchun ruxsatingiz yo'q."));
  try {
    const view = await decideApproval(id, actor, approve ? 'approved' : 'rejected', digest);
    const verdict = approve ? '✅ Tasdiqlandi' : '❌ Rad etildi';
    const text = `${verdict} · ${actor.fullName}\n\n${requestText(view)}`;
    if (messageId === null || !(await editMessageText(chat, messageId, text))) await sendMessage(chat, text);
  } catch (error) {
    await sendMessage(chat, error instanceof AppError ? error.message : "Tasdiqlab bo'lmadi, qayta urinib ko'ring.");
  }
}
