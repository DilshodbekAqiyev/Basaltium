import { Schema, model } from 'mongoose';

/** A raw material the administrators were already warned about: it stays here until its stock recovers, so one shortage is announced once. */
const stockAlertSchema = new Schema(
  {
    item: { type: String, required: true, unique: true },
    since: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

export const StockAlert = model('StockAlert', stockAlertSchema);
