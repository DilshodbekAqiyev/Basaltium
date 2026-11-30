import { numericValue, type QtyFormValues } from '@/lib/qtyForm';
import type { ProductDto } from '@/lib/types';

/** m3 = length·width·thickness (mm) · perPack · packs / 1e9 — same formula as the report. */
export function productM3(product: ProductDto, packs: number): number {
  return (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
}

/** tons = m3 · density (kg/m3) / 1000. */
export function productTons(product: ProductDto, packs: number): number {
  return (productM3(product, packs) * product.density) / 1000;
}

export function productSpec(product: ProductDto): string {
  return `${product.length}×${product.width}×${product.thickness} mm · ${product.density} kg/m³ · ${product.perPack} dona/pachka`;
}

export function productTotals(products: ProductDto[], values: QtyFormValues): { packs: number; m3: number; tons: number } {
  return products.reduce(
    (acc, p) => {
      const packs = numericValue(values, p.id);
      return { packs: acc.packs + packs, m3: acc.m3 + productM3(p, packs), tons: acc.tons + productTons(p, packs) };
    },
    { packs: 0, m3: 0, tons: 0 },
  );
}
