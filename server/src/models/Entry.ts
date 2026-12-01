import { Schema, model, type InferSchemaType } from 'mongoose';
import { ENTRY_KINDS, MAX_BRIGADE_NUMBER, SHIFTS } from '../domain/types.js';

/**
 * One quantity for one item, one day (and shift), one brigade.
 * Brigade kinds (raw_use, product_out) carry shift + brigade; warehouse kinds carry neither.
 */
const entrySchema = new Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    shift: { type: String, enum: [...SHIFTS, null], default: null },
    // Any configured brigade (core 1-4 or a test brigade); routes check it against settings.
    brigade: { type: Number, min: 1, max: MAX_BRIGADE_NUMBER, default: null },
    kind: { type: String, enum: ENTRY_KINDS, required: true },
    item: { type: Schema.Types.ObjectId, required: true },
    qty: { type: Number, required: true, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

entrySchema.index({ date: 1, shift: 1, brigade: 1, kind: 1, item: 1 }, { unique: true });
entrySchema.index({ year: 1, month: 1, kind: 1 });

export type EntryRecord = InferSchemaType<typeof entrySchema>;
export const Entry = model('Entry', entrySchema);
