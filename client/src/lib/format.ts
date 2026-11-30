// Number formatting: space as thousands separator, comma as decimal separator (uz-Latn convention).

const GROUP_SEPARATOR = ' ';
const SPACES = /[\s  ]/g;
const DECIMAL_INPUT = /^[\d\s  ]*([.,]\d*)?$/;

const formatters = new Map<string, Intl.NumberFormat>();

/** Intl.NumberFormat is expensive to build; the report grid formats thousands of cells per render. */
function numberFormatter(maxDecimals: number, minDecimals: number): Intl.NumberFormat {
  const key = `${maxDecimals}|${minDecimals}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: maxDecimals, minimumFractionDigits: minDecimals });
    formatters.set(key, formatter);
  }
  return formatter;
}

/** Plain digits for editable inputs: no grouping and never exponent notation (1e-7 → 0.0000001). */
const inputFormatter = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 20 });

export function formatNumber(value: number | null | undefined, maxDecimals = 2, minDecimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const fixed = numberFormatter(maxDecimals, minDecimals).format(value);
  return fixed.replace(/,/g, GROUP_SEPARATOR).replace('.', ',');
}

/** Blank for null / zero — used inside dense spreadsheet cells. */
export function formatCell(value: number | null | undefined, maxDecimals = 2): string {
  if (value === null || value === undefined || value === 0) return '';
  return formatNumber(value, maxDecimals);
}

export const formatTons = (v: number | null | undefined): string => formatNumber(v, 3);
export const formatPacks = (v: number | null | undefined): string => formatNumber(v, 2);

/** Parses user input; accepts both comma and dot decimals and spaces as group separators. */
export function parseDecimal(raw: string): number | null {
  const cleaned = raw.replace(SPACES, '').replace(',', '.');
  if (cleaned === '' || cleaned === '.' || cleaned === '-') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function isValidDecimalInput(raw: string, allowNegative = false): boolean {
  return DECIMAL_INPUT.test(allowNegative ? raw.replace(/^-/, '') : raw);
}

export function toInputString(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return inputFormatter.format(value).replace('.', ',');
}

export function percentDelta(actual: number | null, norm: number | null): number | null {
  if (actual === null || norm === null || norm === 0) return null;
  return ((actual - norm) / norm) * 100;
}
