// Attendance sheet (табел): who came, who did not, who asked for leave and how many hours, per brigade and month.
// Everyone with access reads it; only the brigade's own brigadier and the superadmin write.
import { Router, type Request } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AttendanceExtra, AttendanceMark, AttendancePosition, AttendanceWorker } from '../models/Attendance.js';
import { buildAttendanceSheet, buildAttendanceWorkbook } from '../export/attendanceSheet.js';
import { summarizePay, type PaySummary, type WorkerPay } from '../domain/payroll.js';
import { ATTENDANCE_STATUSES, DEFAULT_SHIFT_HOURS, type AttendanceStatus } from '../domain/types.js';
import { daysInMonth, isoDate, localClock, parseIsoDate } from '../domain/time.js';
import { config } from '../config.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { currentUser, type SessionUser } from '../lib/auth.js';
import { canEditPay, canReadAttendance, canSeePay, canWriteAttendance } from '../services/permissions.js';
import { audit } from '../services/audit.js';
import { loadExtras, payOfWorker } from '../services/payroll.js';
import { getSettings, textsForBrigade } from '../services/settings.js';
import { brigadeNumberSchema, dateSchema, objectIdSchema, yearMonthSchema } from './schemas.js';

export const attendanceRouter = Router();

/** Positions of the plant's paper tabel, always offered; hand-typed ones are added to them. */
export const DEFAULT_POSITIONS = [
  'Бригадир',
  'Лаборант (навбатчи)',
  'Шихталовчи',
  'Шихтачи (эритувчи)',
  'Тола ҳосил қилиш қурилмаси оператори',
  'Линия оператори',
  'Сараловчи ОТК',
  'Ёрдамчи ишчи',
  'Кадокловчи',
  'Юк ортувчи хайдовчиси',
  'Механик',
  'Тарозибон белгиловчи',
  'Электромантёр',
  'Фенолчи',
  'Насосчи',
  'Оператор',
];

const MAX_WORKERS = 200;
const MAX_MARKS_PER_CALL = 500;

const text = (max: number) => z.string().trim().max(max);

const sheetQuery = yearMonthSchema.extend({ brigade: z.coerce.number().int().pipe(brigadeNumberSchema).optional() });

const workerCreate = z.object({
  brigade: brigadeNumberSchema,
  fullName: text(120).min(2, 'F.I.O kiriting'),
  position: text(120).default(''),
});

const workerPatch = z.object({
  fullName: text(120).min(2).optional(),
  position: text(120).optional(),
  active: z.boolean().optional(),
});

const markSchema = z.object({
  worker: objectIdSchema,
  date: dateSchema,
  /** null clears the cell (a day off). */
  status: z.enum(ATTENDANCE_STATUSES).nullable(),
  hours: z.number().finite().min(0).max(24).nullable().default(null),
});

const marksBody = z.object({
  brigade: brigadeNumberSchema,
  marks: z.array(markSchema).min(1).max(MAX_MARKS_PER_CALL),
});

const MAX_HOURLY_RATE = 10_000_000;
const MAX_MONTH_HOURS = 744;

/** Hourly rates and the month's overtime hours of some workers of one brigade; a field left out stays as it was. */
const payBody = yearMonthSchema.extend({
  brigade: brigadeNumberSchema,
  rows: z
    .array(
      z.object({
        worker: objectIdSchema,
        hourlyRate: z.number().finite().min(0).max(MAX_HOURLY_RATE).optional(),
        overtimeHours: z.number().finite().min(0).max(MAX_MONTH_HOURS).optional(),
        nightOvertimeHours: z.number().finite().min(0).max(MAX_MONTH_HOURS).optional(),
      }),
    )
    .min(1)
    .max(MAX_WORKERS),
});

/** Hours a status carries when none is given: a full shift for day/night, nothing otherwise. */
function resolveHours(status: AttendanceStatus, hours: number | null): number {
  if (status === 'absent' || status === 'leave') return 0;
  return hours ?? DEFAULT_SHIFT_HOURS;
}

export function assertCanWrite(user: SessionUser, brigade: number): void {
  const decision = canWriteAttendance(user, brigade);
  if (!decision.allowed) throw new AppError('FORBIDDEN', decision.reason ?? "O'zgartirish taqiqlangan").withKey(decision.reasonKey ?? 'srv.perm.denied', decision.reasonParams);
}

/** The workers of a brigade with their marks of one month; checks that the user may read that brigade. */
async function loadSheet(req: Request) {
  const user = currentUser(req);
  const query = parse(sheetQuery, req.query);
  const brigade = query.brigade ?? user.brigade ?? 1;
  if (!canReadAttendance(user, brigade)) throw new AppError('FORBIDDEN', "Boshqa brigadaning tabelini ko'ra olmaysiz").withKey('srv.att.otherView');

  const days = daysInMonth(query.year, query.month);
  const first = isoDate(query.year, query.month, 1);
  const last = isoDate(query.year, query.month, days);
  const marks = await AttendanceMark.find({ brigade, date: { $gte: first, $lte: last } }).lean();
  const marked = [...new Set(marks.map((m) => String(m.worker)))].map((id) => new Types.ObjectId(id));
  const workers = await AttendanceWorker.find({ brigade, $or: [{ active: true }, { _id: { $in: marked } }] })
    .sort({ order: 1, createdAt: 1 })
    .lean();

  const byWorker = new Map<string, Record<number, { status: AttendanceStatus; hours: number }>>();
  for (const m of marks) {
    const cells = byWorker.get(String(m.worker)) ?? {};
    cells[parseIsoDate(m.date).day] = { status: m.status as AttendanceStatus, hours: m.hours ?? 0 };
    byWorker.set(String(m.worker), cells);
  }
  // Wages are worked out and sent only to those who may see them; everybody else gets the plain sheet.
  const showPay = canSeePay(user);
  const extras = showPay ? await loadExtras(query.year, query.month, workers.map((w) => String(w._id))) : new Map();
  const payOf = (w: (typeof workers)[number], cells: Record<number, { status: AttendanceStatus; hours: number }>): WorkerPay =>
    payOfWorker(w.hourlyRate, Object.values(cells), extras.get(String(w._id)));
  const rows = workers.map((w) => {
    const marksOfWorker = byWorker.get(String(w._id)) ?? {};
    return {
      id: String(w._id),
      fullName: w.fullName,
      position: w.position ?? '',
      active: w.active,
      // Only the fact is sent: the chat id itself never leaves the server.
      telegram: Boolean(w.telegramChatId),
      marks: marksOfWorker,
      ...(showPay ? { pay: payOf(w, marksOfWorker) } : {}),
    };
  });
  const paySummary: PaySummary | null = showPay ? summarizePay(rows.flatMap((r) => ('pay' in r && r.pay ? [r.pay] : []))) : null;
  return {
    brigade,
    year: query.year,
    month: query.month,
    days,
    canEdit: canWriteAttendance(user, brigade).allowed,
    ...(showPay ? { paySummary, canEditPay: canEditPay(user) } : {}),
    workers: rows,
  };
}

attendanceRouter.get('/', async (req, res) => {
  ok(res, await loadSheet(req));
});

/** The printable sheet of the chosen brigade and month (shown for printing and written to Excel). */
async function loadPrintable(req: Request) {
  const data = await loadSheet(req);
  // The brigade's own signature lines (e.g. its brigadier's name) win over the common ones.
  const { attendanceSignatures, attendanceApproval, attendancePayTitle } = textsForBrigade(await getSettings(), data.brigade);
  // The pay block (approval lines, wages, the fund) is on the sheet only when the reader may see wages.
  const payTexts = 'paySummary' in data ? { approval: attendanceApproval, title: attendancePayTitle } : undefined;
  return { data, sheet: buildAttendanceSheet(data.brigade, data.year, data.month, data.days, data.workers, attendanceSignatures, payTexts) };
}

attendanceRouter.get('/sheet', async (req, res) => {
  ok(res, (await loadPrintable(req)).sheet);
});

attendanceRouter.get('/export', async (req, res) => {
  const { data, sheet } = await loadPrintable(req);
  const buffer = await buildAttendanceWorkbook(sheet);
  await audit(currentUser(req), 'export', 'attendance', { brigade: data.brigade, year: data.year, month: data.month });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="tabel_${data.brigade}-brigada_${data.year}-${String(data.month).padStart(2, '0')}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

/** Hourly rates and overtime hours: the superadmin and the production director type them in; the rest do not even see wages. */
attendanceRouter.put('/pay', async (req, res) => {
  const user = currentUser(req);
  if (!canEditPay(user)) throw new AppError('FORBIDDEN', "Ish haqini faqat admin va ishlab chiqarish direktori kiritadi").withKey('srv.att.payRole');
  const body = parse(payBody, req.body);
  const ids = [...new Set(body.rows.map((r) => r.worker))];
  const found = await AttendanceWorker.countDocuments({ _id: { $in: ids }, brigade: body.brigade });
  if (found !== ids.length) throw new AppError('VALIDATION', "Xodim bu brigadaga tegishli emas").withKey('srv.att.notInBrigade');

  const rateOps = body.rows
    .filter((r) => r.hourlyRate !== undefined)
    .map((r) => ({ updateOne: { filter: { _id: r.worker, brigade: body.brigade }, update: { $set: { hourlyRate: r.hourlyRate } } } }));
  const extraOps = body.rows
    .filter((r) => r.overtimeHours !== undefined || r.nightOvertimeHours !== undefined)
    .map((r) => ({
      updateOne: {
        filter: { worker: r.worker, year: body.year, month: body.month },
        update: {
          $set: {
            updatedBy: user.username,
            ...(r.overtimeHours !== undefined ? { overtimeHours: r.overtimeHours } : {}),
            ...(r.nightOvertimeHours !== undefined ? { nightOvertimeHours: r.nightOvertimeHours } : {}),
          },
        },
        upsert: true,
      },
    }));
  if (rateOps.length > 0) await AttendanceWorker.bulkWrite(rateOps);
  if (extraOps.length > 0) await AttendanceExtra.bulkWrite(extraOps);
  await audit(user, 'update', 'attendance-pay', { brigade: body.brigade, year: body.year, month: body.month, workers: body.rows.length });
  ok(res, { updated: body.rows.length });
});

/** Remembers a hand-typed position so it appears in the picker from now on. */
async function rememberPosition(position: string | undefined): Promise<void> {
  const name = position?.replace(/\s+/g, ' ').trim();
  if (!name || DEFAULT_POSITIONS.includes(name)) return;
  await AttendancePosition.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
}

attendanceRouter.get('/positions', async (_req, res) => {
  const stored = await AttendancePosition.find().lean();
  const all = new Set([...DEFAULT_POSITIONS, ...stored.map((p) => p.name)]);
  ok(res, [...all].sort((a, b) => a.localeCompare(b, 'uz')));
});

attendanceRouter.post('/workers', async (req, res) => {
  const body = parse(workerCreate, req.body);
  assertCanWrite(currentUser(req), body.brigade);
  await rememberPosition(body.position);
  const count = await AttendanceWorker.countDocuments({ brigade: body.brigade, active: true });
  if (count >= MAX_WORKERS) throw new AppError('VALIDATION', `Brigadada ${MAX_WORKERS} tadan ortiq xodim bo'lishi mumkin emas`).withKey('srv.att.maxWorkers', { max: MAX_WORKERS });
  const last = await AttendanceWorker.findOne({ brigade: body.brigade }).sort({ order: -1 }).lean();
  const worker = await AttendanceWorker.create({ ...body, order: (last?.order ?? 0) + 1 });
  await audit(currentUser(req), 'create', 'attendance-worker', { brigade: body.brigade, fullName: body.fullName });
  ok(res, { id: String(worker._id) }, 201);
});

attendanceRouter.put('/workers/:id', async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const patch = parse(workerPatch, req.body);
  const worker = await AttendanceWorker.findById(id);
  if (!worker) throw notFound('Xodim', 'srv.nf.worker');
  assertCanWrite(currentUser(req), worker.brigade);
  await rememberPosition(patch.position);
  worker.set(patch);
  await worker.save();
  await audit(currentUser(req), 'update', 'attendance-worker', { id, ...patch });
  ok(res, { id });
});

attendanceRouter.put('/marks', async (req, res) => {
  const user = currentUser(req);
  const body = parse(marksBody, req.body);
  assertCanWrite(user, body.brigade);

  const today = localClock(new Date(), config.timeZone).date;
  if (body.marks.some((m) => m.date > today)) throw new AppError('VALIDATION', "Kelajak sanasiga belgi qo'yib bo'lmaydi").withKey('srv.att.future');

  const ids = [...new Set(body.marks.map((m) => m.worker))];
  const found = await AttendanceWorker.countDocuments({ _id: { $in: ids }, brigade: body.brigade });
  if (found !== ids.length) throw new AppError('VALIDATION', "Xodim bu brigadaga tegishli emas").withKey('srv.att.notInBrigade');

  const ops = body.marks.map((m) =>
    m.status === null
      ? { deleteOne: { filter: { worker: m.worker, date: m.date } } }
      : {
          updateOne: {
            filter: { worker: m.worker, date: m.date },
            update: { $set: { brigade: body.brigade, status: m.status, hours: resolveHours(m.status, m.hours), updatedBy: user.username } },
            upsert: true,
          },
        },
  );
  await AttendanceMark.bulkWrite(ops);
  await audit(user, 'update', 'attendance', { brigade: body.brigade, cells: body.marks.length });
  ok(res, { updated: body.marks.length });
});
