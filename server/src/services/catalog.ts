import type { Types } from 'mongoose';
import { Product, RawMaterial, type ProductRecord, type RawMaterialRecord } from '../models/Catalog.js';
import { PRODUCT_SECTIONS, RAW_SECTIONS, type ProductDto, type RawMaterialDto } from '../domain/types.js';

type WithId<T> = T & { _id: Types.ObjectId };

export function rawToDto(doc: WithId<RawMaterialRecord>): RawMaterialDto {
  return {
    id: String(doc._id),
    name: doc.name,
    unit: doc.unit,
    section: doc.section,
    dailySection: doc.dailySection ?? null,
    order: doc.order,
    norm: doc.norm ?? null,
    normDisplay: doc.normDisplay ?? 'number',
    perTonDisplay: doc.perTonDisplay ?? 'number',
    trackStock: doc.trackStock ?? true,
    excludeFromSubtotal: doc.excludeFromSubtotal ?? false,
    allocate: doc.allocate ?? false,
    hiddenInExport: doc.hiddenInExport ?? false,
    active: doc.active ?? true,
  };
}

export function productToDto(doc: WithId<ProductRecord>): ProductDto {
  return {
    id: String(doc._id),
    name: doc.name,
    length: doc.length,
    width: doc.width,
    thickness: doc.thickness,
    density: doc.density,
    perPack: doc.perPack,
    section: doc.section,
    order: doc.order,
    active: doc.active ?? true,
    testOnly: doc.testOnly ?? false,
  };
}

const bySectionThenOrder =
  <T extends { section: string; order: number; name: string }>(sections: readonly string[]) =>
  (a: T, b: T): number =>
    sections.indexOf(a.section) - sections.indexOf(b.section) || a.order - b.order || a.name.localeCompare(b.name);

export async function listRaws(): Promise<RawMaterialDto[]> {
  const docs = await RawMaterial.find().lean();
  return docs.map(rawToDto).sort(bySectionThenOrder(RAW_SECTIONS));
}

export async function listProducts(): Promise<ProductDto[]> {
  const docs = await Product.find().lean();
  return docs.map(productToDto).sort(bySectionThenOrder(PRODUCT_SECTIONS));
}
