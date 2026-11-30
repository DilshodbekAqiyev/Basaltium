import { Schema, model, type InferSchemaType } from 'mongoose';
import { NORM_DISPLAYS, PRODUCT_SECTIONS, RAW_SECTIONS } from '../domain/types.js';

const rawMaterialSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    section: { type: String, enum: RAW_SECTIONS, required: true },
    order: { type: Number, required: true, default: 0 },
    /** Norm per 1 tonne of product ("1тн у-н Норма"). Stone-section norm is shared (merged cell). */
    norm: { type: Number, default: null },
    normDisplay: { type: String, enum: NORM_DISPLAYS, default: 'number' },
    perTonDisplay: { type: String, enum: NORM_DISPLAYS, default: 'number' },
    /** Warehouse stock columns (opening / КИРИМ / closing) are filled for this item. */
    trackStock: { type: Boolean, default: true },
    excludeFromSubtotal: { type: Boolean, default: false },
    /** Shown as an allocation column (M..U) on the products sheet. */
    allocate: { type: Boolean, default: false },
    hiddenInExport: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    length: { type: Number, required: true, min: 0 },
    width: { type: Number, required: true, min: 0 },
    thickness: { type: Number, required: true, min: 0 },
    density: { type: Number, required: true, min: 0 },
    perPack: { type: Number, required: true, min: 0 },
    section: { type: String, enum: PRODUCT_SECTIONS, required: true },
    order: { type: Number, required: true, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type RawMaterialRecord = InferSchemaType<typeof rawMaterialSchema>;
export type ProductRecord = InferSchemaType<typeof productSchema>;
export const RawMaterial = model('RawMaterial', rawMaterialSchema);
export const Product = model('Product', productSchema);
