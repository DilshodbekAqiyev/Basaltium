import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * The internal warehouse (ichki ombor): spare parts kept for production. Fully apart from the monthly report, the
 * finished-goods stock and the sales: nothing here is read by them and they write nothing here.
 */
export const SPARE_MOVE_KINDS = ['in', 'out'] as const;
export type SpareMoveKind = (typeof SPARE_MOVE_KINDS)[number];

const spareItemSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    /** Free text the keeper picks: dona, kg, metr, litr, komplekt ... */
    unit: { type: String, required: true, trim: true, maxlength: 20 },
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export type SpareItemRecord = InferSchemaType<typeof spareItemSchema>;
export const SpareItem = model('SpareItem', spareItemSchema);

const spareMoveSchema = new Schema(
  {
    item: { type: Schema.Types.ObjectId, ref: 'SpareItem', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    kind: { type: String, enum: SPARE_MOVE_KINDS, required: true },
    /** In the item's own unit; kilograms and metres may be fractional. */
    qty: { type: Number, required: true, min: 0 },
    /** Who it came from (kirim) or who took it / what for (chiqim). */
    party: { type: String, trim: true, default: '' },
    note: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

spareMoveSchema.index({ date: 1 });
spareMoveSchema.index({ item: 1, date: 1 });

export type SpareMoveRecord = InferSchemaType<typeof spareMoveSchema>;
export const SpareMove = model('SpareMove', spareMoveSchema);
