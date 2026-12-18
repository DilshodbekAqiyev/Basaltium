// Current shift, brigade schedule and per-shift brigade reports.
import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { config } from '../config.js';
import { Entry } from '../models/Entry.js';
import { ShiftAssignment } from '../models/Period.js';
import { Product, RawMaterial } from '../models/Catalog.js';
import { User } from '../models/User.js';
import { AppError, ok, parse } from '../lib/http.js';
import { currentUser, requirePerm, type SessionUser } from '../lib/auth.js';
import { currentShift, daysInMonth, generateRotation, isoDate, parseIsoDate, type ShiftRef } from '../domain/time.js';
import { type BrigadeNumber, type EntryKind, type Shift } from '../domain/types.js';
import { canReadShift, canWriteShift } from '../services/permissions.js';
import { assertBrigade, getSettings, openBrigades, textsForBrigade } from '../services/settings.js';
import { listProducts, listRaws } from '../services/catalog.js';
import { buildScheduleWorkbook } from '../export/scheduleSheet.js';
import { buildShiftSheet, buildShiftWorkbook } from '../export/shiftSheet.js';
import { isMonthLocked } from '../services/reports.js';
import { audit } from '../services/audit.js';
import { onShiftReportSaved } from '../services/shiftApproval.js';
import { checkShiftNormsSoon } from '../services/normAlert.js';
import { brigadeNumberSchema, coreBrigadeSchema, dateSchema, qtyRecordSchema, shiftSchema, yearMonthSchema } from './schemas.js';

export const shiftsRouter = Router();

async function scheduledBrigade(ref: ShiftRef): Promise<BrigadeNumber | null> {
  const row = await ShiftAssignment.findOne({ date: ref.date, shift: ref.shift }).lean();
  return (row?.brigade ?? null) as BrigadeNumber | null;
}

shiftsRouter.get('/shift/current', async (_req, res) => {
  const now = currentShift(new Date(), config.timeZone);
  ok(res, { ...now, brigade: await scheduledBrigade(now), serverTime: new Date().toISOString() });
});

// ---------------- schedule ----------------
function monthDates(year: number, month: number): string[] {
  return Array.from({ length: daysInMonth(year, month) }, (_, i) => isoDate(year, month, i + 1));
}

async function monthAssignments(year: number, month: number) {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  const rows = await ShiftAssignment.find({ date: { $regex: `^${prefix}` } }).sort({ date: 1, shift: 1 }).lean();
  return rows.map((r) => ({ date: r.date, shift: r.shift as Shift, brigade: r.brigade as BrigadeNumber }));
}

shiftsRouter.get('/schedule', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  ok(res, { assignments: await monthAssignments(year, month) });
});

shiftsRouter.get('/schedule/export', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  const [assignments, settings] = await Promise.all([monthAssignments(year, month), getSettings()]);
  const buffer = await buildScheduleWorkbook({
    year,
    month,
    assignments,
    companyName: settings.texts.companyName,
    today: currentShift(new Date(), config.timeZone).date,
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="smena_jadvali_${year}_${String(month).padStart(2, '0')}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

const scheduleUpdateSchema = z.object({
  assignments: z
    .array(z.object({ date: dateSchema, shift: shiftSchema, brigade: coreBrigadeSchema.nullable() }))
    .min(1)
    .max(200),
});

shiftsRouter.put('/schedule', requirePerm('schedule', 'update'), async (req, res) => {
  const { assignments } = parse(scheduleUpdateSchema, req.body);
  await ShiftAssignment.bulkWrite(
    assignments.map((a) =>
      a.brigade === null
        ? { deleteOne: { filter: { date: a.date, shift: a.shift } } }
        : { updateOne: { filter: { date: a.date, shift: a.shift }, update: { $set: { brigade: a.brigade } }, upsert: true } },
    ),
  );
  await audit(currentUser(req), 'update', 'schedule', { count: assignments.length, assignments: assignments.slice(0, 10) });
  const months = [...new Set(assignments.map((a) => a.date.slice(0, 7)))].sort();
  const lists = await Promise.all(months.map((ym) => monthAssignments(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))));
  ok(res, { assignments: lists.flat() });
});

const generateSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  pattern: z.enum(['2-2-4', '1-1-2']),
  anchorDate: dateSchema,
  order: z
    .array(coreBrigadeSchema)
    .length(4)
    .refine((o) => new Set(o).size === 4, "Brigadalar tartibi takrorlanmasin"),
});

shiftsRouter.post('/schedule/generate', requirePerm('schedule', 'create'), async (req, res) => {
  const body = parse(generateSchema, req.body);
  const generated = generateRotation(body.pattern, body.anchorDate, body.order as BrigadeNumber[], monthDates(body.year, body.month));
  await ShiftAssignment.bulkWrite(
    generated.map((a) => ({
      updateOne: { filter: { date: a.date, shift: a.shift }, update: { $set: { brigade: a.brigade } }, upsert: true },
    })),
  );
  await audit(currentUser(req), 'generate', 'schedule', { year: body.year, month: body.month, pattern: body.pattern, order: body.order });
  ok(res, { assignments: await monthAssignments(body.year, body.month) });
});

// ---------------- shift reports ----------------
const BRIGADE_ENTRY_KINDS = ['raw_use', 'product_out'] as const satisfies readonly EntryKind[];

const shiftRefSchema = z.object({ date: dateSchema, shift: shiftSchema, brigade: z.coerce.number().pipe(brigadeNumberSchema) });

async function buildShiftReport(user: SessionUser, ref: ShiftRef & { brigade: BrigadeNumber }) {
  const { year, month } = parseIsoDate(ref.date);
  const [entries, scheduled, locked] = await Promise.all([
    Entry.find({ date: ref.date, shift: ref.shift, brigade: ref.brigade, kind: { $in: BRIGADE_ENTRY_KINDS } }).lean(),
    scheduledBrigade(ref),
    isMonthLocked(year, month),
  ]);
  const decision = canWriteShift({ user, target: ref, scheduledBrigade: scheduled, monthLocked: locked, now: currentShift(new Date(), config.timeZone) });
  const raw_use: Record<string, number> = {};
  const product_out: Record<string, number> = {};
  let latest: (typeof entries)[number] | null = null;
  for (const e of entries) {
    (e.kind === 'raw_use' ? raw_use : product_out)[String(e.item)] = e.qty;
    const at = (e as { updatedAt?: Date }).updatedAt;
    if (at && (!latest || at > ((latest as { updatedAt?: Date }).updatedAt ?? new Date(0)))) latest = e;
  }
  const updatedBy = latest ? (await User.findById(latest.updatedBy, { fullName: 1 }).lean())?.fullName ?? null : null;
  return {
    ...ref,
    scheduledBrigade: scheduled,
    locked,
    canEdit: decision.allowed,
    reason: decision.reason,
    reasonKey: decision.reasonKey ?? null,
    reasonParams: decision.reasonParams ?? null,
    raw_use,
    product_out,
    updatedAt: latest ? ((latest as { updatedAt?: Date }).updatedAt?.toISOString() ?? null) : null,
    updatedBy,
  };
}

shiftsRouter.get('/shift-reports', async (req, res) => {
  const ref = parse(shiftRefSchema, req.query);
  const user = currentUser(req);
  await assertBrigade(ref.brigade, { forWrite: false });
  if (!canReadShift(user, ref.brigade, openBrigades(await getSettings()))) {
    throw new AppError('FORBIDDEN', "Bu brigadaning ma'lumotlarini ko'ra olmaysiz").withKey('srv.shift.otherView');
  }
  ok(res, await buildShiftReport(user, ref));
});

/** The daily sheets of one shift: what the brigade handed over and what the shift chief reports. */
async function loadShiftSheet(user: SessionUser, ref: ShiftRef & { brigade: BrigadeNumber }) {
  await assertBrigade(ref.brigade, { forWrite: false });
  const settings = await getSettings();
  if (!canReadShift(user, ref.brigade, openBrigades(settings))) {
    throw new AppError('FORBIDDEN', "Bu brigadaning ma'lumotlarini ko'ra olmaysiz").withKey('srv.shift.otherView');
  }
  const [entries, raws, products] = await Promise.all([
    Entry.find({ date: ref.date, shift: ref.shift, brigade: ref.brigade, kind: { $in: BRIGADE_ENTRY_KINDS } }).lean(),
    listRaws(),
    listProducts(),
  ]);
  const raw_use: Record<string, number> = {};
  const product_out: Record<string, number> = {};
  for (const e of entries) (e.kind === 'raw_use' ? raw_use : product_out)[String(e.item)] = e.qty;
  return buildShiftSheet({ ...ref, raw_use, product_out, raws, products, texts: textsForBrigade(settings, ref.brigade) });
}

shiftsRouter.get('/shift-reports/sheet', async (req, res) => {
  const ref = parse(shiftRefSchema, req.query);
  ok(res, await loadShiftSheet(currentUser(req), ref));
});

shiftsRouter.get('/shift-reports/sheet/export', async (req, res) => {
  const ref = parse(shiftRefSchema, req.query);
  const user = currentUser(req);
  const buffer = await buildShiftWorkbook(await loadShiftSheet(user, ref));
  await audit(user, 'export', 'shift_report', { date: ref.date, shift: ref.shift, brigade: ref.brigade });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="smena_${ref.date}_${ref.shift}_${ref.brigade}_brigada.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

const shiftReportBody = shiftRefSchema.extend({ raw_use: qtyRecordSchema, product_out: qtyRecordSchema });

shiftsRouter.put('/shift-reports', async (req, res) => {
  const body = parse(shiftReportBody, req.body);
  const user = currentUser(req);
  await assertBrigade(body.brigade, { forWrite: true });
  const { year, month } = parseIsoDate(body.date);
  const [scheduled, locked] = await Promise.all([scheduledBrigade(body), isMonthLocked(year, month)]);
  const decision = canWriteShift({ user, target: body, scheduledBrigade: scheduled, monthLocked: locked, now: currentShift(new Date(), config.timeZone) });
  if (!decision.allowed) throw new AppError(locked ? 'LOCKED' : 'FORBIDDEN', decision.reason ?? 'Ruxsat yo‘q').withKey(decision.reasonKey ?? 'srv.perm.denied', decision.reasonParams);

  // Test-only grades only on hidden added brigades' shifts: open brigades' figures are seen by others.
  const allowTestOnly = !openBrigades(await getSettings()).has(body.brigade);
  await assertItemsExist(Object.keys(body.raw_use), Object.keys(body.product_out), { allowTestOnly });
  const ops = [
    ...entryOps(body, 'raw_use', body.raw_use, user, year, month),
    ...entryOps(body, 'product_out', body.product_out, user, year, month),
  ];
  await writeEntries(ops);
  await audit(user, 'save', 'shift_report', {
    date: body.date,
    shift: body.shift,
    brigade: body.brigade,
    raw_use: body.raw_use,
    product_out: body.product_out,
  });
  // With shift approval on, the saved packs wait for the warehouse manager. Best effort: a Telegram hiccup never fails the save.
  await onShiftReportSaved({ date: body.date, shift: body.shift, brigade: body.brigade }).catch((err: unknown) => {
    process.stderr.write(`[approval] ${err instanceof Error ? err.message : String(err)}\n`);
  });
  // A raw material used far above its norm is announced to the people the administrator chose (best effort).
  await checkShiftNormsSoon({ date: body.date, shift: body.shift, brigade: body.brigade });
  ok(res, await buildShiftReport(user, body));
});

/** Test-only grades are accepted on test-brigade shifts only: elsewhere they would vanish from the report. */
export async function assertItemsExist(rawIds: string[], productIds: string[], options: { allowTestOnly: boolean } = { allowTestOnly: false }): Promise<void> {
  const productFilter = options.allowTestOnly ? { active: true } : { active: true, testOnly: { $ne: true } };
  const [raws, products] = await Promise.all([
    rawIds.length ? RawMaterial.countDocuments({ _id: { $in: rawIds }, active: true }) : 0,
    productIds.length ? Product.countDocuments({ _id: { $in: productIds }, ...productFilter }) : 0,
  ]);
  if (raws !== rawIds.length || products !== productIds.length) {
    throw new AppError('VALIDATION', "Ro'yxatda yo'q xom ashyo yoki mahsulot yuborildi").withKey('srv.shift.unknownItem');
  }
}

/**
 * Applies entry upserts. Two simultaneous saves of the same slot can both try to insert and one
 * hits the unique index (E11000); retrying once turns that insert into an update.
 */
export async function writeEntries(ops: ReturnType<typeof entryOps>): Promise<void> {
  if (!ops.length) return;
  try {
    await Entry.bulkWrite(ops, { ordered: false });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    await Entry.bulkWrite(ops, { ordered: false });
  }
}

/** Upserts positive quantities and deletes cleared ones (null or 0) for one shift/day slot. */
export function entryOps(
  slot: { date: string; shift: Shift | null; brigade: BrigadeNumber | null },
  kind: EntryKind,
  values: Record<string, number | null>,
  user: SessionUser,
  year: number,
  month: number,
) {
  return Object.entries(values).map(([item, qty]) => {
    const filter = { date: slot.date, shift: slot.shift, brigade: slot.brigade, kind, item: new Types.ObjectId(item) };
    if (qty === null || qty === 0) return { deleteOne: { filter } };
    return {
      updateOne: {
        filter,
        update: { $set: { qty, year, month, updatedBy: new Types.ObjectId(user.id) }, $setOnInsert: { createdBy: new Types.ObjectId(user.id) } },
        upsert: true,
      },
    };
  });
}

const listQuery = yearMonthSchema.extend({ brigade: z.coerce.number().pipe(brigadeNumberSchema).optional() });

shiftsRouter.get('/shift-reports/list', async (req, res) => {
  const { year, month, brigade } = parse(listQuery, req.query);
  const user = currentUser(req);
  const match: Record<string, unknown> = { year, month, kind: { $in: BRIGADE_ENTRY_KINDS } };
  const open = openBrigades(await getSettings());
  if (brigade) {
    if (!canReadShift(user, brigade, open)) throw new AppError('FORBIDDEN', "Bu brigadaning ma'lumotlarini ko'ra olmaysiz").withKey('srv.shift.otherView');
    match.brigade = brigade;
  } else if (user.role === 'brigadier') {
    // Same visibility as single shifts: open brigades see each other, a hidden one only itself.
    match.brigade = open.has(user.brigade ?? 0) ? { $in: [...open] } : user.brigade;
  }
  const [entries, products, users] = await Promise.all([
    Entry.find(match).lean(),
    Product.find({}, { length: 1, width: 1, thickness: 1, density: 1, perPack: 1 }).lean(),
    User.find({}, { fullName: 1 }).lean(),
  ]);
  const productById = new Map(products.map((p) => [String(p._id), p]));
  const nameById = new Map(users.map((u) => [String(u._id), u.fullName]));
  const groups = new Map<string, { date: string; shift: Shift; brigade: BrigadeNumber; packs: number; tons: number; rawItems: number; productItems: number; updatedAt: Date; updatedBy: string }>();
  for (const e of entries) {
    const key = `${e.date}|${e.shift}|${e.brigade}`;
    const at = (e as { updatedAt?: Date }).updatedAt ?? new Date(0);
    const group = groups.get(key) ?? {
      date: e.date,
      shift: e.shift as Shift,
      brigade: e.brigade as BrigadeNumber,
      packs: 0,
      tons: 0,
      rawItems: 0,
      productItems: 0,
      updatedAt: at,
      updatedBy: nameById.get(String(e.updatedBy)) ?? '',
    };
    if (e.kind === 'product_out') {
      group.packs += e.qty;
      group.productItems += 1;
      const p = productById.get(String(e.item));
      if (p) group.tons += ((p.length * p.width * p.thickness * p.perPack * e.qty) / 1e9) * (p.density / 1000);
    } else {
      group.rawItems += 1;
    }
    if (at > group.updatedAt) {
      group.updatedAt = at;
      group.updatedBy = nameById.get(String(e.updatedBy)) ?? '';
    }
    groups.set(key, group);
  }
  const list = [...groups.values()]
    .sort((a, b) => (a.date === b.date ? (a.shift === b.shift ? a.brigade - b.brigade : a.shift === 'day' ? 1 : -1) : a.date < b.date ? 1 : -1))
    .map((g) => ({ ...g, updatedAt: g.updatedAt.toISOString() }));
  ok(res, list);
});
