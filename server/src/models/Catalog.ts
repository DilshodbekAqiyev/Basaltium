import { Schema, model, type InferSchemaType } from 'mongoose';
import { DAILY_SECTIONS, NORM_DISPLAYS, PRODUCT_SECTIONS, RAW_SECTIONS } from '../domain/types.js';

const rawMaterialSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    section: { type: String, enum: RAW_SECTIONS, required: true },
    /** Placement on the daily shift sheets; null follows `section`. */
    dailySection: { type: String, enum: [...DAILY_SECTIONS, null], default: null },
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
  // Indexes are built by bootstrap after it removes legacy duplicates; an automatic build on
  // connect would fail on those duplicates (and memoize the failure in Model.init()).
  { timestamps: true, autoIndex: false },
);

/**
 * Natural keys: two active items with the same key are the same thing. Partial (active only),
 * so deactivated duplicates kept for history never block a new or re-activated item.
 */
export const RAW_NATURAL_KEY = ['section', 'name'] as const;
/** The name is part of the key: a marka named differently (FACADE 100) is its own product beside П-100 of equal dimensions. */
export const PRODUCT_NATURAL_KEY = ['section', 'length', 'width', 'thickness', 'density', 'perPack', 'name'] as const;
/** Index name of the key before `name` joined it; it must go or it keeps rejecting same-dimension products. */
export const LEGACY_PRODUCT_INDEX = 'section_1_length_1_width_1_thickness_1_density_1_perPack_1';
const ACTIVE_ONLY = { partialFilterExpression: { active: true } };

rawMaterialSchema.index(Object.fromEntries(RAW_NATURAL_KEY.map((k) => [k, 1])), { unique: true, ...ACTIVE_ONLY });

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
    /** Added by a test-brigade brigadier: kept out of common reports and core pickers until a core user adds it too. */
    testOnly: { type: Boolean, default: false },
  },
  { timestamps: true, autoIndex: false },
);
productSchema.index(Object.fromEntries(PRODUCT_NATURAL_KEY.map((k) => [k, 1])), { unique: true, ...ACTIVE_ONLY });

export type RawMaterialRecord = InferSchemaType<typeof rawMaterialSchema>;
export type ProductRecord = InferSchemaType<typeof productSchema>;
export const RawMaterial = model('RawMaterial', rawMaterialSchema);
export const Product = model('Product', productSchema);
