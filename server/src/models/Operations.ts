import { Schema, model } from 'mongoose';
import { DOWNTIME_REASONS, MAX_DOWNTIME_MINUTES, SCRAP_REASONS } from '../domain/operations.js';
import { MAX_BRIGADE_NUMBER, SHIFTS } from '../domain/types.js';

const date = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };
const shiftFields = {
  date,
  year: { type: Number, required: true },
  month: { type: Number, required: true, min: 1, max: 12 },
  shift: { type: String, enum: SHIFTS, required: true },
  brigade: { type: Number, required: true, min: 1, max: MAX_BRIGADE_NUMBER },
  note: { type: String, trim: true, default: '' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
};

/** The month's target in tons for the whole plant. */
const planSchema = new Schema(
  {
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    tons: { type: Number, required: true, min: 0 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
planSchema.index({ year: 1, month: 1 }, { unique: true });

/** A stretch of a shift when the line did not run, and why. */
const downtimeSchema = new Schema(
  {
    ...shiftFields,
    minutes: { type: Number, required: true, min: 1, max: MAX_DOWNTIME_MINUTES },
    reason: { type: String, enum: DOWNTIME_REASONS, required: true },
  },
  { timestamps: true },
);
downtimeSchema.index({ year: 1, month: 1, date: -1 });

/** Packs of a grade written off as scrap in a shift. Kept apart from the stock: it records what was lost, not what is on hand. */
const scrapSchema = new Schema(
  {
    ...shiftFields,
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    packs: { type: Number, required: true, min: 0.01 },
    reason: { type: String, enum: SCRAP_REASONS, required: true },
  },
  { timestamps: true },
);
scrapSchema.index({ year: 1, month: 1, date: -1 });

/** Money a customer paid. What they owe is their sales less these payments (services/debts.ts). */
const paymentSchema = new Schema(
  {
    customer: { type: String, required: true, trim: true },
    date,
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    amount: { type: Number, required: true, min: 1 },
    note: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
paymentSchema.index({ customer: 1, date: -1 });

export const ProductionPlan = model('ProductionPlan', planSchema);
export const Downtime = model('Downtime', downtimeSchema);
export const Scrap = model('Scrap', scrapSchema);
export const Payment = model('Payment', paymentSchema);
