// Sales (товар накладная) rules that need no database: volumes, weights, amounts and the document number.

/** Values of a sale that are picked from earlier entries (and remembered when new): the "lookup" kinds. */
export const LOOKUP_KINDS = ['customer', 'transport', 'vehicle', 'driver', 'guard', 'receiver', 'keeper'] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

/** Seller block of the nakladnoy (the plant itself); the same on every document. */
export const SELLER = {
  name: '"SURXON SENDVICH" MCHJ (310585629)',
  address: 'Surxondaryo v. Termiz t. "Termiz EIZ", Ayritom MFY, Ayritom ko\'cha 16B uy',
} as const;

export interface SaleProductSpec {
  length: number;
  width: number;
  thickness: number;
  density: number;
  perPack: number;
}

export interface LineFigures {
  /** Cubic metres of the packs. */
  m3: number;
  tons: number;
  /** Price per m³ × m³, whole sums; null while no price is given. */
  amount: number | null;
}

/** Volume, weight and amount of `packs` packs of a grade (dimensions in mm, density in kg/m³). */
export function lineFigures(product: SaleProductSpec, packs: number, price: number | null): LineFigures {
  const m3 = (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
  return { m3, tons: (m3 * product.density) / 1000, amount: price === null ? null : Math.round(m3 * price) };
}

/** "51/12": the 51st nakladnoy of December. */
export function saleNumber(seq: number, month: number): string {
  return `${seq}/${String(month).padStart(2, '0')}`;
}
