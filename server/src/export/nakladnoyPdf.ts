// Товар накладная as a PDF in the layout of the Excel sheet (export/nakladnoy.ts): two identical copies, one for the
// seller and one for the buyer, stacked on a single A4 page. Cyrillic needs an embedded font: Carlito (Calibri's twin) ships with the code.
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { nakladnoyProductName } from '../domain/sales.js';
import type { SaleView } from '../services/sales.js';
import { boldFontSubsets, regularFontSubsets } from './pdfFonts.js';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 24;
const COPY_GAP = 12;
/** № | Товар номи | Ўлчов бирлиги | Пачка ичи | Миқдори | Пачка сони | Жами сумма (the Excel template's widths). */
const WIDTHS = [4.5, 50, 12, 9.5, 11, 10.5, 17];
const MIN_LINE_ROWS = 6;
/** Natural row heights in points. Each copy scales them all so the two copies fill the page, like the printed sheet does. */
const ROW = { title: 20, info: 16, party: 22, address: 28, head: 22, line: 17, total: 15, cargo: 15 };
const CARGO_ROWS = 7;
const FIXED_HEIGHT = ROW.title + 2 * ROW.info + ROW.party + ROW.address + ROW.head + ROW.total + CARGO_ROWS * ROW.cargo;
const MIN_SCALE = 0.5;
const MAX_SCALE = 1.5;
const SIGNATURE = 'Имзо: ____________';
const BORDER = rgb(0, 0, 0);
/** The dashed cut line between the two copies, as on the printed sheet. */
const CUT_LINE = rgb(0.47, 0.47, 0.47);
const FILL = rgb(0.95, 0.95, 0.95);

/** The sizes of the printed sheet (client printNakladnoy.ts): body 9.5 pt, product names / addresses / cargo block 10.5 pt, title 12.5 pt. */
const BASE_SIZE = 9.5;
const STRONG_SIZE = 10.5;
const TITLE_SIZE = 12.5;

/** One typeface made of a font's script subsets: each character is drawn from the first subset that has a glyph for it. */
class Face {
  constructor(private readonly parts: readonly { font: PDFFont; chars: ReadonlySet<number> }[]) {}

  /** The text cut into runs that each use a single subset. */
  runs(text: string): { font: PDFFont; text: string }[] {
    const runs: { font: PDFFont; text: string }[] = [];
    for (const char of text) {
      const code = char.codePointAt(0) ?? 0;
      const font = (this.parts.find((part) => part.chars.has(code)) ?? this.parts[0]).font;
      const last = runs[runs.length - 1];
      if (last && last.font === font) last.text += char;
      else runs.push({ font, text: char });
    }
    return runs;
  }

  widthOfTextAtSize(text: string, size: number): number {
    return this.runs(text).reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, size), 0);
  }
}

interface Fonts {
  regular: Face;
  bold: Face;
}

interface Cell {
  /** Left edge and width in points, measured from the content's left edge. */
  x: number;
  width: number;
  text: string | null;
  bold?: boolean;
  size?: number;
  align?: 'left' | 'center' | 'right';
  fill?: boolean;
}

const money = (value: number): string => Math.round(value).toLocaleString('en-US').replace(/,/g, ' ');

/** "2026-12-08" → "08.12.2026". */
const displayDate = (iso: string): string => iso.split('-').reverse().join('.');

/** Greedy word wrap; a word wider than the cell is cut at the character that no longer fits. */
function wrap(text: string, font: Face, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    let rest = word;
    while (font.widthOfTextAtSize(rest, size) > maxWidth && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws one row of bordered cells whose top edge is at `top` (measured down from the page's top). */
function drawRow(page: PDFPage, fonts: Fonts, top: number, height: number, cells: Cell[]): void {
  for (const cell of cells) {
    const x = MARGIN + cell.x;
    const y = PAGE.height - top - height;
    page.drawRectangle({ x, y, width: cell.width, height, borderColor: BORDER, borderWidth: 0.6, ...(cell.fill ? { color: FILL } : {}) });
    if (!cell.text) continue;
    const font = cell.bold ? fonts.bold : fonts.regular;
    const size = cell.size ?? BASE_SIZE;
    const lineHeight = size * 1.2;
    const lines = wrap(cell.text, font, size, cell.width - 6).slice(0, Math.max(1, Math.floor(height / lineHeight)));
    const blockHeight = lines.length * lineHeight;
    lines.forEach((text, i) => {
      const textWidth = font.widthOfTextAtSize(text, size);
      const left = cell.align === 'center' ? x + (cell.width - textWidth) / 2 : cell.align === 'right' ? x + cell.width - 3 - textWidth : x + 3;
      const baseline = PAGE.height - top - (height - blockHeight) / 2 - size * 0.85 - i * lineHeight;
      let cursor = left;
      for (const run of font.runs(text)) {
        page.drawText(run.text, { x: cursor, y: baseline, size, font: run.font });
        cursor += run.font.widthOfTextAtSize(run.text, size);
      }
    });
  }
}

/** Column edges of the seven-column table, scaled to the page's content width. */
function columns(contentWidth: number): { x: number; width: number }[] {
  const total = WIDTHS.reduce((acc, w) => acc + w, 0);
  let x = 0;
  return WIDTHS.map((w) => {
    const width = (w / total) * contentWidth;
    const column = { x, width };
    x += width;
    return column;
  });
}

/** Draws one copy with its top edge at `top`; returns the height it used. */
function drawCopy(page: PDFPage, fonts: Fonts, top: number, sale: SaleView, availableHeight: number): number {
  const contentWidth = PAGE.width - 2 * MARGIN;
  const cols = columns(contentWidth);
  const splitAt = cols[2].x;
  const left = { x: 0, width: splitAt };
  const right = { x: splitAt, width: contentWidth - splitAt };
  const rows = Math.max(MIN_LINE_ROWS, sale.lines.length);
  // One scale for every row so the copy fills its half of the page; the text shrinks only when a long sale squeezes the rows.
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, availableHeight / (FIXED_HEIGHT + rows * ROW.line)));
  const fontScale = Math.min(1, scale);

  let y = top;
  const row = (height: number, cells: Cell[]): void => {
    const sized = cells.map((cell) => ({ ...cell, size: (cell.size ?? BASE_SIZE) * fontScale }));
    drawRow(page, fonts, y, height * scale, sized);
    y += height * scale;
  };
  const both = (height: number, l: Omit<Cell, 'x' | 'width'>, r: Omit<Cell, 'x' | 'width'>): void => row(height, [{ ...left, ...l }, { ...right, ...r }]);

  const title = sale.status === 'cancelled' ? 'ТОВАР НАКЛАДНАЯ (ЮК ЖЎНАТИШ ҲУЖЖАТИ) — БЕКОР ҚИЛИНГАН' : 'ТОВАР НАКЛАДНАЯ (ЮК ЖЎНАТИШ ҲУЖЖАТИ)';
  row(ROW.title, [{ x: 0, width: contentWidth, text: title, bold: true, size: TITLE_SIZE, align: 'center' }]);
  both(ROW.info, { text: `Накладной ${sale.number}`, bold: true }, { text: `Сана: ${displayDate(sale.date)}`, bold: true });
  both(ROW.info, { text: 'Сотувчи (Жўнатувчи):', bold: true, fill: true }, { text: 'Олувчи (Харидор):', bold: true, fill: true });
  both(ROW.party, { text: `Корхона номи: ${sale.sellerName}`, bold: true }, { text: `Корхона: ${sale.customer}`, bold: true });
  both(ROW.address, { text: `Манзил: ${sale.sellerAddress}`, bold: true, size: STRONG_SIZE }, { text: `Манзил: ${sale.customerAddress}`, bold: true, size: STRONG_SIZE });

  const head = ['№', 'Товар номи', 'Ўлчов бирлиги', 'Пачка ичи', 'Миқдори (м³)', 'Пачка сони', 'Жами сумма'];
  row(ROW.head, head.map((text, i) => ({ ...cols[i], text, bold: true, align: 'center', fill: true, ...(i === 1 ? { size: STRONG_SIZE } : {}) })));
  for (let i = 0; i < rows; i++) {
    const line = sale.lines[i];
    row(ROW.line, [
      { ...cols[0], text: String(i + 1), align: 'center' },
      { ...cols[1], text: line ? nakladnoyProductName(line.name) : null, bold: true, size: STRONG_SIZE },
      { ...cols[2], text: 'м.куб', align: 'center' },
      { ...cols[3], text: line ? `${line.perPack} ш` : null, align: 'center' },
      { ...cols[4], text: line ? line.m3.toFixed(3) : null, align: 'right' },
      { ...cols[5], text: line ? `${line.packs} п` : null, align: 'center' },
      { ...cols[6], text: line?.amount != null ? money(line.amount) : null, align: 'right' },
    ]);
  }
  row(ROW.total, [
    { x: 0, width: cols[3].x, text: 'Жами:', bold: true, align: 'right', fill: true },
    { ...cols[3], text: null, fill: true },
    { ...cols[4], text: sale.totals.m3.toFixed(3), bold: true, align: 'right', fill: true },
    { ...cols[5], text: `${sale.totals.packs} п`, bold: true, align: 'center', fill: true },
    { ...cols[6], text: sale.totals.amount !== null ? money(sale.totals.amount) : null, bold: true, align: 'right', fill: true },
  ]);

  both(ROW.cargo, { text: 'Юк маълумотлари', bold: true, fill: true, size: STRONG_SIZE }, { text: 'Топширдим / Қабул қилдим', bold: true, align: 'center', fill: true });
  both(ROW.cargo, { text: `Юк оғирлиги: ${sale.totals.tons.toFixed(2)} т`, bold: true, size: STRONG_SIZE }, { text: 'Топширди (омборчи):', bold: true });
  both(ROW.cargo, { text: `Транспорт тури: ${sale.transport}`, bold: true, size: STRONG_SIZE }, { text: `ФИШ: ${sale.handedBy}`, bold: true });
  both(ROW.cargo, { text: `Автомашина рақами: ${sale.vehicle}`, bold: true, size: STRONG_SIZE }, { text: SIGNATURE, bold: true });
  both(ROW.cargo, { text: `ФИШ: ${sale.driver}`, bold: true, size: STRONG_SIZE }, { text: 'Қабул қилди (олувчи):', bold: true });
  both(ROW.cargo, { text: `Tел: ${sale.driverPhone}`, bold: true, size: STRONG_SIZE }, { text: `ФИШ: ${sale.receiver}`, bold: true });
  both(ROW.cargo, { text: `Охрана: ${sale.guard}`, bold: true, size: STRONG_SIZE }, { text: SIGNATURE, bold: true });
  return y - top;
}

export async function buildNakladnoyPdf(sale: SaleView): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const face = async (subsets: readonly string[]): Promise<Face> =>
    new Face(
      await Promise.all(
        subsets.map(async (base64) => {
          const font = await doc.embedFont(Buffer.from(base64, 'base64'), { subset: true });
          return { font, chars: new Set(font.getCharacterSet()) };
        }),
      ),
    );
  const fonts: Fonts = { regular: await face(regularFontSubsets), bold: await face(boldFontSubsets) };
  doc.setTitle(`Накладной ${sale.number}`);
  const page = doc.addPage([PAGE.width, PAGE.height]);
  // The seller keeps one copy, the buyer the other: the same document twice on one page.
  const available = (PAGE.height - 2 * MARGIN - COPY_GAP) / 2;
  const used = drawCopy(page, fonts, MARGIN, sale, available);
  const cutY = PAGE.height - (MARGIN + used + COPY_GAP / 2);
  page.drawLine({ start: { x: MARGIN, y: cutY }, end: { x: PAGE.width - MARGIN, y: cutY }, thickness: 0.6, color: CUT_LINE, dashArray: [3, 2] });
  drawCopy(page, fonts, MARGIN + used + COPY_GAP, sale, available);
  return Buffer.from(await doc.save());
}
