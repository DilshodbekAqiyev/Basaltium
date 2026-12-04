import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * One delivery of a raw material (a truck or rail load): the quantity on the delivery note, the quantity
 * actually accepted, and where it came from. The accepted quantities of a day feed the warehouse `raw_in` entry.
 */
const receiptSchema = new Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    item: { type: Schema.Types.ObjectId, ref: 'RawMaterial', required: true },
    /** Quantity on the delivery note ("Кирим хати бўйича"). */
    invoiceQty: { type: Number, required: true, min: 0 },
    /** Quantity accepted at the plant ("Кабул қилиб олингани"); this is what enters the stock. */
    acceptedQty: { type: Number, required: true, min: 0 },
    supplier: { type: String, required: true, trim: true },
    /** Rail deliveries: number of wagons. */
    wagons: { type: Number, min: 0, default: null },
    /** Free-text comment ("izoh"). */
    note: { type: String, trim: true, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

receiptSchema.index({ date: 1, item: 1 });
receiptSchema.index({ year: 1, month: 1 });

export type ReceiptRecord = InferSchemaType<typeof receiptSchema>;
export const Receipt = model('Receipt', receiptSchema);
