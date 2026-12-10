import { t } from '@/i18n/store';
import { numericValue, type QtyFormValues } from '@/lib/qtyForm';
import type { ProductDto, ProductSection } from '@/lib/types';

/** m3 = length·width·thickness (mm) · perPack · packs / 1e9 — same formula as the report. */
export function productM3(product: ProductDto, packs: number): number {
  return (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
}

/** m2 = length·width (mm) · perPack · packs / 1e6 — face area of the plates. */
export function productM2(product: ProductDto, packs: number): number {
  return (product.length * product.width * product.perPack * packs) / 1e6;
}

/** tons = m3 · density (kg/m3) / 1000. */
export function productTons(product: ProductDto, packs: number): number {
  return (productM3(product, packs) * product.density) / 1000;
}

export function productSpec(product: ProductDto): string {
  return t('product.spec', {
    length: product.length,
    width: product.width,
    thickness: product.thickness,
    density: product.density,
    perPack: product.perPack,
  });
}

const SORT_SUFFIX: Record<ProductSection, string> = { main: '', nk: ' (нк)', sort2: ' (2-сорт)', sort3: ' (3-сорт)' };

/** Same naming the server gives a grade created without a name (see server domain/defaults.ts). */
export function productAutoName(spec: Pick<ProductDto, 'length' | 'width' | 'thickness' | 'density' | 'section'>): string {
  return `П-${spec.density} (${spec.length}*${spec.width}*${spec.thickness})${SORT_SUFFIX[spec.section]}`;
}

/** The grade's name without its sort suffix: "FACADE 100 (нк)" and "FACADE 100" are sorts of one marka. */
export function markaBaseName(product: Pick<ProductDto, 'name' | 'section'>): string {
  const suffix = SORT_SUFFIX[product.section];
  return suffix && product.name.endsWith(suffix) ? product.name.slice(0, -suffix.length) : product.name;
}

/** The name a sort of a marka gets: its base name plus the sort suffix. */
export const sortName = (baseName: string, section: ProductSection): string => `${baseName}${SORT_SUFFIX[section]}`;

export interface ProductTotals {
  packs: number;
  m2: number;
  m3: number;
  tons: number;
}

export function productTotals(products: ProductDto[], values: QtyFormValues): ProductTotals {
  return products.reduce(
    (acc, p) => {
      const packs = numericValue(values, p.id);
      return {
        packs: acc.packs + packs,
        m2: acc.m2 + productM2(p, packs),
        m3: acc.m3 + productM3(p, packs),
        tons: acc.tons + productTons(p, packs),
      };
    },
    { packs: 0, m2: 0, m3: 0, tons: 0 },
  );
}
