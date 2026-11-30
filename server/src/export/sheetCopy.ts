// Copies a template worksheet's frame, rows and styles into a new worksheet row by row,
// so items can be added/removed while every font, fill, border and size stays the original's.
import type ExcelJS from 'exceljs';

export type ValueCopy = 'constants' | 'strings' | 'none';
export type CellValue = ExcelJS.CellValue;

const clone = <T>(value: T): T => (value === undefined ? value : structuredClone(value));

export class SheetBuilder {
  constructor(
    readonly tpl: ExcelJS.Worksheet,
    readonly out: ExcelJS.Worksheet,
  ) {}

  /** Sheet-level settings: zoom/page-break view, print setup, default sizes and column widths. */
  copyFrame(printArea: string): void {
    const { tpl, out } = this;
    out.properties = clone(tpl.properties);
    out.views = clone(tpl.views);
    out.pageSetup = { ...clone(tpl.pageSetup), printArea };
    out.headerFooter = clone(tpl.headerFooter);
    out.state = tpl.state;
    // Column defaults (width, hidden, style) first: cells created later inherit the column style,
    // exactly as Excel renders cells that are absent from the template file.
    const columns = tpl.columns ?? [];
    columns.forEach((col, index) => {
      const target = out.getColumn(index + 1);
      if (col.width !== undefined) target.width = col.width;
      if (col.hidden) target.hidden = true;
      if (col.outlineLevel) target.outlineLevel = col.outlineLevel;
      if (col.style && Object.keys(col.style).length > 0) target.style = clone(col.style);
    });
  }

  /**
   * Copies height/visibility and the style of every cell that exists in template row `tplRow`.
   * Only cells present in the template file are created, so the output XML mirrors the original.
   */
  copyRow(tplRow: number, outRow: number, values: ValueCopy): void {
    const src = this.tpl.getRow(tplRow);
    const dst = this.out.getRow(outRow);
    if (src.height !== undefined) dst.height = src.height;
    dst.hidden = Boolean(src.hidden);
    for (const from of existingCells(src)) {
      const to = dst.getCell(Number(from.col));
      to.style = clone(from.style);
      if (values === 'none') continue;
      const value = from.value;
      if (value === null || value === undefined) continue;
      if (typeof value === 'string' || (values === 'constants' && isConstant(value))) to.value = clone(value);
    }
  }

  set(address: string, value: CellValue): void {
    if (value === null || value === undefined) {
      // Clearing must not materialize a cell the template never had (it would gain the column style).
      if (this.hasCell(address)) this.out.getCell(address).value = null;
      return;
    }
    this.out.getCell(address).value = value;
  }

  private hasCell(address: string): boolean {
    const match = /^([A-Z]+)(\d+)$/.exec(address);
    if (!match) return true;
    const row = this.out.findRow(Number(match[2]));
    if (!row) return false;
    const col = [...match[1]].reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
    return existingCells(row).some((cell) => Number(cell.col) === col);
  }

  formula(address: string, formula: string, result: number | string | null): void {
    const cleaned = formula.startsWith('=') ? formula.slice(1) : formula;
    this.out.getCell(address).value =
      result === null ? { formula: cleaned } : ({ formula: cleaned, result } as ExcelJS.CellFormulaValue);
  }

  /** Numeric input cell: writes the number, or leaves the cell empty when there is no value. */
  number(address: string, value: number | null | undefined): void {
    this.set(address, value ?? null);
  }
}

/** Cells loaded from the file (ExcelJS keeps them in a sparse `_cells` array; getCell would create new ones). */
function existingCells(row: ExcelJS.Row): ExcelJS.Cell[] {
  const cells = (row as unknown as { _cells?: (ExcelJS.Cell | undefined)[] })._cells ?? [];
  return cells.filter((cell): cell is ExcelJS.Cell => cell !== undefined);
}

function isConstant(value: CellValue): boolean {
  return typeof value === 'number' || typeof value === 'boolean' || value instanceof Date;
}

/** Round to 10 decimals so cached results do not show float noise (e.g. 0.30000000000000004). */
export function tidy(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return value === null ? null : 0;
  return Math.round(value * 1e10) / 1e10;
}
