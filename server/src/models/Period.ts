import { Schema, model, type InferSchemaType } from 'mongoose';
import { BRIGADE_NUMBERS, SHIFTS } from '../domain/types.js';

/** Per-month state: lock flag and explicit opening balances (otherwise carried from last month). */
const periodSchema = new Schema(
  {
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    locked: { type: Boolean, default: false },
    lockedAt: { type: Date, default: null },
    lockedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    rawOpening: { type: Map, of: Number, default: {} },
    productOpening: { type: Map, of: Number, default: {} },
  },
  { timestamps: true },
);
periodSchema.index({ year: 1, month: 1 }, { unique: true });

/** Which brigade works a given shift. */
const shiftAssignmentSchema = new Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    shift: { type: String, enum: SHIFTS, required: true },
    brigade: { type: Number, enum: BRIGADE_NUMBERS, required: true },
  },
  { timestamps: true },
);
shiftAssignmentSchema.index({ date: 1, shift: 1 }, { unique: true });

const auditSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    username: { type: String, default: '' },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    details: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditSchema.index({ createdAt: -1 });

const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'main' },
    data: { type: Schema.Types.Mixed, required: true },
    /** Bumped on every save; a save must name the revision it was edited from. */
    revision: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false },
);

export type PeriodRecord = InferSchemaType<typeof periodSchema>;
export const Period = model('Period', periodSchema);
export const ShiftAssignment = model('ShiftAssignment', shiftAssignmentSchema);
export const AuditLog = model('AuditLog', auditSchema);
export const SettingsModel = model('Settings', settingsSchema);
