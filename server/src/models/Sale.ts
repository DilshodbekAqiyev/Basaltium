import { Schema, model, type InferSchemaType } from 'mongoose';
import { LOOKUP_KINDS } from '../domain/sales.js';

const lineSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    /** Whole packs ("пачка сони"). */
    packs: { type: Number, required: true, min: 0 },
    /** Price per m³; null while unknown. */
    price: { type: Number, min: 0, default: null },
  },
  { _id: false },
);

/**
 * One товар накладная: what left the warehouse, for whom and on what vehicle. An active sale takes its packs out of the
 * finished-goods stock (the stock ledger reads the sales); cancelling it puts them back. Sales are separate from the
 * monthly report: they never write `product_sale` entries.
 */
const saleSchema = new Schema(
  {
    /** "51/12"; empty for a sale adopted from a hand-typed quantity of the daily form. */
    number: { type: String, default: '' },
    /** Sequence inside the month; absent on adopted sales. */
    seq: { type: Number },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
    /** The selling company as written on this nakladnoy; empty on sales made before it could be written. */
    sellerName: { type: String, trim: true, default: '' },
    sellerAddress: { type: String, trim: true, default: '' },
    customer: { type: String, required: true, trim: true },
    customerAddress: { type: String, trim: true, default: '' },
    transport: { type: String, trim: true, default: '' },
    vehicle: { type: String, trim: true, default: '' },
    driver: { type: String, trim: true, default: '' },
    driverPhone: { type: String, trim: true, default: '' },
    guard: { type: String, trim: true, default: '' },
    /** Who received the goods for the buyer. */
    receiver: { type: String, trim: true, default: '' },
    /** The warehouse keeper who handed the goods over ("Топширди (омборчи)"). */
    handedBy: { type: String, trim: true, default: '' },
    note: { type: String, trim: true, default: '' },
    lines: { type: [lineSchema], default: [] },
    /** Legacy: sales adopted from the daily form by an earlier version; the one-time bootstrap cleanup removes them. */
    adopted: { type: Boolean, default: false },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

saleSchema.index({ date: 1 });
saleSchema.index({ year: 1, month: 1, seq: 1 }, { unique: true, partialFilterExpression: { seq: { $exists: true } } });

export type SaleRecord = InferSchemaType<typeof saleSchema>;
export const Sale = model('Sale', saleSchema);

/** A value picked from earlier sales (buyer, vehicle, driver ...); new ones are added when a sale is saved. */
const lookupSchema = new Schema(
  {
    kind: { type: String, enum: LOOKUP_KINDS, required: true },
    value: { type: String, required: true, trim: true },
    /** The buyer's address, the driver's phone number. */
    extra: { type: String, trim: true, default: '' },
  },
  { timestamps: true },
);
lookupSchema.index({ kind: 1, value: 1 }, { unique: true });

export const Lookup = model('Lookup', lookupSchema);

/** Monthly sequence of nakladnoy numbers (one document per month, `_id` = "sale:2026-12"). */
const counterSchema = new Schema({ _id: { type: String }, seq: { type: Number, default: 0 } });
export const Counter = model('Counter', counterSchema);
