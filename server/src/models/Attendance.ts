import { Schema, model } from 'mongoose';
import { ATTENDANCE_STATUSES, MAX_BRIGADE_NUMBER } from '../domain/types.js';

/** A worker of a brigade as listed in its attendance sheet. People differ per brigade. */
const workerSchema = new Schema(
  {
    brigade: { type: Number, min: 1, max: MAX_BRIGADE_NUMBER, required: true },
    fullName: { type: String, required: true, trim: true },
    position: { type: String, default: '', trim: true },
    order: { type: Number, default: 0 },
    /** Removed workers stay (their past marks are kept) but leave the sheet of later months. */
    active: { type: Boolean, default: true },
    /** Telegram chat of the worker (set when he opens the invite link his brigadier gave him); receives the brigadier's messages. */
    telegramChatId: { type: String, default: null },
    /** Pay for one hour in so'm; set by the superadmin or the production director, never by the brigadier. */
    hourlyRate: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true },
);
workerSchema.index({ brigade: 1, active: 1, order: 1 });
workerSchema.index({ telegramChatId: 1 }, { unique: true, partialFilterExpression: { telegramChatId: { $type: 'string' } } });

/** One cell of the sheet: a worker's status and hours on a date (YYYY-MM-DD). No row = no mark. */
const markSchema = new Schema(
  {
    worker: { type: Schema.Types.ObjectId, ref: 'AttendanceWorker', required: true },
    brigade: { type: Number, required: true },
    date: { type: String, required: true },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    hours: { type: Number, min: 0, max: 24, default: 0 },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);
markSchema.index({ worker: 1, date: 1 }, { unique: true });
markSchema.index({ brigade: 1, date: 1 });

/** A position typed in by hand once: from then on it is offered in the position picker of every brigade. */
const positionSchema = new Schema({ name: { type: String, required: true, unique: true, trim: true } }, { timestamps: true });

/** Overtime hours of one worker in one month: typed in by hand, as the paper pay sheet has no marks for them. */
const extraSchema = new Schema(
  {
    worker: { type: Schema.Types.ObjectId, ref: 'AttendanceWorker', required: true },
    year: { type: Number, required: true },
    month: { type: Number, min: 1, max: 12, required: true },
    overtimeHours: { type: Number, min: 0, default: 0 },
    nightOvertimeHours: { type: Number, min: 0, default: 0 },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);
extraSchema.index({ worker: 1, year: 1, month: 1 }, { unique: true });
extraSchema.index({ year: 1, month: 1 });

export const AttendancePosition = model('AttendancePosition', positionSchema);
export const AttendanceExtra = model('AttendanceExtra', extraSchema);
export const AttendanceWorker = model('AttendanceWorker', workerSchema);
export const AttendanceMark = model('AttendanceMark', markSchema);
