// Sales (товар накладная): the view of a sale, numbering, the stock check and the mirror into the warehouse `product_sale`
// entries. The mirror keeps stock and reports on one source, exactly like raw-material receipts feed `raw_in`.
import { Types } from 'mongoose';
import { lineFigures, saleNumber, type LookupKind } from '../domain/sales.js';
import { parseIsoDate } from '../domain/time.js';
import { AppError } from '../lib/http.js';
import type { SessionUser } from '../lib/auth.js';
import { Product } from '../models/Catalog.js';
import { Entry } from '../models/Entry.js';
import { Counter, Lookup, Sale, type SaleRecord } from '../models/Sale.js';
import { entryOps, writeEntries } from '../routes/shifts.js';
import { finishedGoodsStock } from './stock.js';

/** Buyer label of the sale that adopts a quantity typed by hand into the daily warehouse form. */
export const MANUAL_BUYER = 'Kunlik ombor formasida kiritilgan';

type SaleDoc = SaleRecord & { _id: Types.ObjectId };
type ProductDoc = { _id: Types.ObjectId; name: string; length: number; width: number; thickness: number; density: number; perPack: number };

export interface SaleLineView {
  product: string;
  name: string;
  perPack: number;
  packs: number;
  price: number | null;
  m3: number;
  tons: number;
  amount: number | null;
}

export interface SaleTotals {
  packs: number;
  m3: number;
  tons: number;
  amount: number | null;
}

export interface SaleView {
  id: string;
  number: string;
  date: string;
  status: 'active' | 'cancelled';
  adopted: boolean;
  customer: string;
  customerAddress: string;
  transport: string;
  vehicle: string;
  driver: string;
  driverPhone: string;
  guard: string;
  receiver: string;
  handedBy: string;
  note: string;
  lines: SaleLineView[];
  totals: SaleTotals;
}

export async function productsById(sales: SaleDoc[]): Promise<Map<string, ProductDoc>> {
  const ids = [...new Set(sales.flatMap((s) => s.lines.map((l) => String(l.product))))];
  const docs = ids.length ? await Product.find({ _id: { $in: ids } }).lean() : [];
  return new Map(docs.map((p) => [String(p._id), p]));
}

/** Views of sales loaded with `.lean()`; one product query serves them all. */
export async function viewsOf(docs: SaleDoc[]): Promise<SaleView[]> {
  const products = await productsById(docs);
  return docs.map((doc) => saleView(doc, products));
}

export function saleView(sale: SaleDoc, products: Map<string, ProductDoc>): SaleView {
  const lines = sale.lines.map((line): SaleLineView => {
    const product = products.get(String(line.product));
    const price = line.price ?? null;
    const figures = product ? lineFigures(product, line.packs, price) : { m3: 0, tons: 0, amount: null };
    return { product: String(line.product), name: product?.name ?? '?', perPack: product?.perPack ?? 0, packs: line.packs, price, ...figures };
  });
  const amounts = lines.map((l) => l.amount).filter((a): a is number => a !== null);
  return {
    id: String(sale._id),
    number: sale.number ?? '',
    date: sale.date,
    status: sale.status === 'cancelled' ? 'cancelled' : 'active',
    adopted: Boolean(sale.adopted),
    customer: sale.customer,
    customerAddress: sale.customerAddress ?? '',
    transport: sale.transport ?? '',
    vehicle: sale.vehicle ?? '',
    driver: sale.driver ?? '',
    driverPhone: sale.driverPhone ?? '',
    guard: sale.guard ?? '',
    receiver: sale.receiver ?? '',
    handedBy: sale.handedBy ?? '',
    note: sale.note ?? '',
    lines,
    totals: {
      packs: lines.reduce((acc, l) => acc + l.packs, 0),
      m3: lines.reduce((acc, l) => acc + l.m3, 0),
      tons: lines.reduce((acc, l) => acc + l.tons, 0),
      amount: amounts.length ? amounts.reduce((acc, a) => acc + a, 0) : null,
    },
  };
}

/** The next number of the month: 1/12, 2/12 ... Cancelled sales keep theirs, so numbers never repeat. */
export async function nextNumber(year: number, month: number): Promise<{ seq: number; number: string }> {
  const counter = await Counter.findOneAndUpdate({ _id: `sale:${year}-${month}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' }).lean();
  const seq = counter?.seq ?? 1;
  return { seq, number: saleNumber(seq, month) };
}

/**
 * Throws when a product would go below zero on `date`. `release` holds the packs a sale being edited already holds:
 * they are in the day's balance, so they count as available again for the edited version.
 */
export async function assertStock(date: string, wanted: Map<string, number>, release: Map<string, number>): Promise<void> {
  const sheet = await finishedGoodsStock(date);
  const short: string[] = [];
  for (const [id, packs] of wanted) {
    const row = sheet.rows.find((r) => r.id === id);
    const available = (row?.balance ?? 0) + (release.get(id) ?? 0);
    if (packs > available) short.push(`${row?.name ?? id}: omborda ${available} pachka, ${packs} pachka so'raldi`);
  }
  if (short.length) throw new AppError('CONFLICT', `Omborda yetarli tayyor mahsulot yo'q. ${short.join('; ')}`);
}

/** product_sale of the day = packs of its active sales per product (cleared when none are left). */
export async function syncProductSales(date: string, productIds: string[], user: SessionUser): Promise<void> {
  const ids = [...new Set(productIds)];
  if (!ids.length) return;
  const rows = await Sale.aggregate<{ _id: Types.ObjectId; packs: number }>([
    { $match: { date, status: 'active' } },
    { $unwind: '$lines' },
    { $match: { 'lines.product': { $in: ids.map((id) => new Types.ObjectId(id)) } } },
    { $group: { _id: '$lines.product', packs: { $sum: '$lines.packs' } } },
  ]);
  const totals = Object.fromEntries(ids.map((id) => [id, rows.find((r) => String(r._id) === id)?.packs ?? 0]));
  const { year, month } = parseIsoDate(date);
  await writeEntries(entryOps({ date, shift: null, brigade: null }, 'product_sale', totals, user, year, month));
}

/** A day that already has a hand-typed product_sale keeps that quantity as its own sale before nakladnoys replace it. */
export async function adoptManualSales(date: string, productIds: string[], user: SessionUser): Promise<void> {
  const ids = [...new Set(productIds)].map((id) => new Types.ObjectId(id));
  const withSales = new Set((await Sale.distinct('lines.product', { date, status: 'active' })).map(String));
  const manual = await Entry.find({ date, kind: 'product_sale', item: { $in: ids } }).lean();
  const lines = manual.filter((e) => e.qty > 0 && !withSales.has(String(e.item))).map((e) => ({ product: e.item, packs: e.qty, price: null }));
  if (!lines.length) return;
  const { year, month } = parseIsoDate(date);
  const by = new Types.ObjectId(user.id);
  await Sale.create({ date, year, month, customer: MANUAL_BUYER, adopted: true, lines, createdBy: by, updatedBy: by });
}

export interface LookupValue {
  kind: LookupKind;
  value: string;
  extra?: string;
}

/** Remembers new buyers, vehicles, drivers ... so the next nakladnoy can pick them from the list. */
export async function rememberLookups(values: LookupValue[]): Promise<void> {
  for (const { kind, value, extra } of values) {
    if (!value) continue;
    try {
      await Lookup.updateOne({ kind, value }, extra ? { $set: { extra } } : { $setOnInsert: { extra: '' } }, { upsert: true });
    } catch (err) {
      // A concurrent save added the same value first: nothing left to do.
      if ((err as { code?: number }).code !== 11000) throw err;
    }
  }
}

export async function listLookups(): Promise<Record<LookupKind, { value: string; extra: string }[]>> {
  const rows = await Lookup.find().lean();
  const grouped: Record<LookupKind, { value: string; extra: string }[]> = { customer: [], transport: [], vehicle: [], driver: [], guard: [], receiver: [], keeper: [] };
  for (const row of rows) grouped[row.kind as LookupKind]?.push({ value: row.value, extra: row.extra ?? '' });
  for (const list of Object.values(grouped)) list.sort((a, b) => a.value.localeCompare(b.value));
  return grouped;
}
