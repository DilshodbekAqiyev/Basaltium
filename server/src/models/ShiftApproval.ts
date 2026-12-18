import { Schema, model, type InferSchemaType } from 'mongoose';
import { MAX_BRIGADE_NUMBER, SHIFTS } from '../domain/types.js';

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/**
 * The warehouse manager's decision on what one brigade produced in one shift. While the feature is on, the packs of a shift
 * that is pending or rejected stay out of the stock and the monthly report; an approved shift counts. A shift with no record
 * (everything saved before the feature was switched on) counts too.
 */
const approvalSchema = new Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    shift: { type: String, enum: SHIFTS, required: true },
    brigade: { type: Number, min: 1, max: MAX_BRIGADE_NUMBER, required: true },
    status: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    /** Fingerprint of the shift's packs the request was made for: a decision only counts for the figures that were shown. */
    digest: { type: String, default: '' },
    /** When the request went to the warehouse manager's Telegram; null until then, and again after the brigadier changed the report. */
    sentAt: { type: Date, default: null },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedByName: { type: String, default: '' },
    note: { type: String, default: '' },
  },
  { timestamps: true },
);
approvalSchema.index({ date: 1, shift: 1, brigade: 1 }, { unique: true });
approvalSchema.index({ status: 1, date: -1 });

export type ShiftApprovalRecord = InferSchemaType<typeof approvalSchema>;
export const ShiftApproval = model('ShiftApproval', approvalSchema);
