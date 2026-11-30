// Row/column geometry of the original workbook (template.xlsx) and the slot-planning logic that
// maps a variable number of catalog items onto template rows while keeping every style intact.

export const RAW_SHEET_NAME = 'xomashyo';

/** First column of the first day block (day 31) on each sheet; blocks are 5 columns wide, days descending. */
export const RAW_FIRST_DAY_COL = 18; // R
export const PRODUCT_FIRST_DAY_COL = 34; // AH
export const DAY_BLOCKS = 31;
export const BLOCK_WIDTH = 5;

export interface SectionSlots {
  /** Template rows used for items, in order (first / middles / last carry different borders). */
  slots: number[];
  /** Template row of the section subtotal ("ЖАМИ:"), if any. */
  subtotal: number | null;
}

export const RAW_TEMPLATE = {
  headerRows: [1, 2, 3, 4, 5, 6],
  sections: {
    stone: { slots: [7, 8, 9, 10], subtotal: 11 },
    chemical: { slots: [12, 13, 14, 15, 16, 17, 18, 19], subtotal: 20 },
    utility: { slots: [21, 22, 23, 24, 25], subtotal: null },
  } satisfies Record<string, SectionSlots>,
  /** Rows after the last item: blank row, two signature rows, then blank formatted rows. */
  trailingFrom: 26,
  trailingTo: 48,
  /** Last template row whose text values are meaningful (signatures); later rows are copied blank. */
  lastValueRow: 28,
  signatureRows: [27, 28],
  printAreaLastRow: 28,
};

export const PRODUCT_TEMPLATE = {
  headerRows: [1, 2, 3, 4, 5],
  sections: {
    main: { slots: [6, 7, 8, 9, 10, 11, 12], subtotal: 13 },
    nk: { slots: [14, 15, 16, 17], subtotal: 18 },
  } satisfies Record<string, SectionSlots>,
  spacerRow: 19,
  grandTotalRow: 20,
  trailingFrom: 21,
  trailingTo: 50,
  lastValueRow: 27,
  signatureRows: [22, 23, 24],
  printAreaLastRow: 25,
};

/**
 * Picks the template row for item `index` of `count` items. With the template's own count the
 * mapping is the identity; otherwise first/last keep their border style and middles cycle.
 */
export function pickSlot(slots: readonly number[], index: number, count: number): number {
  if (count === slots.length) return slots[index];
  if (count === 1) return slots[slots.length - 1]; // the last slot's bottom border meets the subtotal row
  if (index === 0) return slots[0];
  if (index === count - 1) return slots[slots.length - 1];
  if (slots.length <= 2) return slots[0];
  const middles = slots.slice(1, -1);
  return middles[(index - 1) % middles.length];
}

export function columnLetter(col: number): string {
  let n = col;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

export function columnNumber(letters: string): number {
  return [...letters.toUpperCase()].reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
}

/** Column of sub-column `sub` (0 = С, 1..4 = brigades) of the block that holds `day`. */
export function dayColumn(firstDayCol: number, day: number, sub: number): number {
  const block = DAY_BLOCKS - day; // day 31 → block 0
  return firstDayCol + block * BLOCK_WIDTH + sub;
}

/** "+R7+W7+AB7+…" over the same sub-column of all 31 blocks (as in the original formulas). */
export function blockSumFormula(firstDayCol: number, sub: number, row: number): string {
  const refs: string[] = [];
  for (let block = 0; block < DAY_BLOCKS; block += 1) {
    refs.push(`${columnLetter(firstDayCol + block * BLOCK_WIDTH + sub)}${row}`);
  }
  return `+${refs.join('+')}`;
}

/** SUM over listed rows of one column; uses a range when rows are contiguous. */
export function sumRowsFormula(col: string, rows: readonly number[]): string {
  if (rows.length === 0) return '0';
  const contiguous = rows.every((r, i) => i === 0 || r === rows[i - 1] + 1);
  if (contiguous) return `SUM(${col}${rows[0]}:${col}${rows[rows.length - 1]})`;
  return `+${rows.map((r) => `${col}${r}`).join('+')}`;
}

/** Row height estimate for a wrapped item name in column B when it differs from the template's. */
export function estimateNameHeight(name: string, templateHeight: number | undefined, charsPerLine = 30): number {
  const lines = Math.max(1, Math.ceil(name.length / charsPerLine));
  const base = templateHeight ?? 22.8;
  return Math.max(base, Math.round(lines * 23.25 * 100) / 100);
}
