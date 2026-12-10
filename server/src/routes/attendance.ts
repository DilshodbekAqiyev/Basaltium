// Attendance sheet (табел): who came, who did not, who asked for leave and how many hours, per brigade and month.
// Everyone with access reads it; only the brigade's own brigadier and the superadmin write.
import { Router, type Request } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AttendanceMark, AttendancePosition, AttendanceWorker } from '../models/Attendance.js';
import { buildAttendanceSheet, buildAttendanceWorkbook } from '../export/attendanceSheet.js';
import { ATTENDANCE_STATUSES, DEFAULT_SHIFT_HOURS, type AttendanceStatus } from '../domain/types.js';
import { daysInMonth, isoDate, localClock, parseIsoDate } from '../domain/time.js';
import { config } from '../config.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { currentUser, type SessionUser } from '../lib/auth.js';
import { canReadAttendance, canWriteAttendance } from '../services/permissions.js';
import { audit } from '../services/audit.js';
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
  return {
    brigade,
    year: query.year,
    month: query.month,
    days,
    canEdit: canWriteAttendance(user, brigade).allowed,
    workers: workers.map((w) => ({
      id: String(w._id),
      fullName: w.fullName,
      position: w.position ?? '',
      active: w.active,
      // Only the fact is sent: the chat id itself never leaves the server.
      telegram: Boolean(w.telegramChatId),
      marks: byWorker.get(String(w._id)) ?? {},
    })),
  };
}

attendanceRouter.get('/', async (req, res) => {
  ok(res, await loadSheet(req));
});

/** The printable sheet of the chosen brigade and month (shown for printing and written to Excel). */
async function loadPrintable(req: Request) {
  const data = await loadSheet(req);
  // The brigade's own signature lines (e.g. its brigadier's name) win over the common ones.
  const { attendanceSignatures } = textsForBrigade(await getSettings(), data.brigade);
  return { data, sheet: buildAttendanceSheet(data.brigade, data.year, data.month, data.days, data.workers, attendanceSignatures) };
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
