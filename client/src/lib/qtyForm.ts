// Helpers for editable quantity grids: string form values ⇄ QtyMap / patch bodies.
import { parseDecimal, toInputString } from './format';
import type { QtyMap, QtyPatch } from './types';

export type QtyFormValues = Record<string, string>;

export function toFormValues(map: QtyMap | undefined, ids: readonly string[]): QtyFormValues {
  const values: QtyFormValues = {};
  for (const id of ids) values[id] = toInputString(map?.[id]);
  return values;
}

/**
 * Every listed id is sent: a number, or null to remove an existing entry.
 * With `zeroIsEmpty` (default) a typed 0 also removes the entry; pass false where 0 is meaningful (overrides).
 */
export function buildPatch(values: QtyFormValues, ids: readonly string[], zeroIsEmpty = true): QtyPatch {
  const patch: QtyPatch = {};
  for (const id of ids) {
    const parsed = parseDecimal(values[id] ?? '');
    patch[id] = parsed === null || (zeroIsEmpty && parsed === 0) ? null : parsed;
  }
  return patch;
}

export function isFormDirty(values: QtyFormValues, original: QtyMap | undefined, ids: readonly string[], zeroIsEmpty = true): boolean {
  const normalize = (v: number | null): number | null => (zeroIsEmpty && v === 0 ? null : v);
  return ids.some((id) => normalize(parseDecimal(values[id] ?? '')) !== normalize(original?.[id] ?? null));
}

export function numericValue(values: QtyFormValues, id: string): number {
  return parseDecimal(values[id] ?? '') ?? 0;
}
