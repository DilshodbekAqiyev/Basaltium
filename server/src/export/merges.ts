import type ExcelJS from 'exceljs';
import { columnLetter, columnNumber } from './layout.js';

interface Range {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

function parseRange(ref: string): Range {
  const match = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref);
  if (!match) throw new Error(`Bad merge range ${ref}`);
  return {
    left: columnNumber(match[1]),
    top: Number(match[2]),
    right: columnNumber(match[3]),
    bottom: Number(match[4]),
  };
}

export function templateMerges(ws: ExcelJS.Worksheet): string[] {
  // `model.merges` lists ranges such as "A1:D3".
  const merges = (ws.model as unknown as { merges?: string[] }).merges ?? [];
  return [...merges];
}

/**
 * Re-applies template merges on the output sheet. Merges on rows that exist once are translated with
 * `fixed`; a merge spanning exactly one item section (e.g. the shared stone norm D7:D10) is stretched
 * over that section's output rows via `stretch`.
 */
export function applyMerges(
  out: ExcelJS.Worksheet,
  merges: string[],
  fixed: Map<number, number>,
  stretch: (top: number, bottom: number) => { top: number; bottom: number } | null,
): void {
  for (const ref of merges) {
    const r = parseRange(ref);
    const top = fixed.get(r.top);
    const bottom = fixed.get(r.bottom);
    let target: { top: number; bottom: number } | null = null;
    if (top !== undefined && bottom !== undefined && bottom - top === r.bottom - r.top) target = { top, bottom };
    else target = stretch(r.top, r.bottom);
    if (!target) continue;
    if (target.top === target.bottom && r.left === r.right) continue;
    out.mergeCells(`${columnLetter(r.left)}${target.top}:${columnLetter(r.right)}${target.bottom}`);
  }
}
