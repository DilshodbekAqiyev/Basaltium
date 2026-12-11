// Sales (товар накладная): the view of a sale, numbering and the stock check. Sales live in their own collection and
// never write report entries: the stock ledger (services/reports.ts) reads them, the monthly report does not.
import { Types } from 'mongoose';
import { SELLER, lineFigures, saleNumber, type LookupKind } from '../domain/sales.js';
import { AppError } from '../lib/http.js';
import { Product } from '../models/Catalog.js';
import { Counter, Lookup, Sale, type SaleRecord } from '../models/Sale.js';
import { finishedGoodsStock } from './stock.js';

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
  /** The selling company; the plant's own block for a nakladnoy that has none of its own. */
  sellerName: string;
  sellerAddress: string;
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
    sellerName: sale.sellerName || SELLER.name,
    sellerAddress: sale.sellerName ? (sale.sellerAddress ?? '') : SELLER.address,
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

export interface SalesShare {
  name: string;
  packs: number;
  m3: number;
  tons: number;
}

/** What the dashboard shows of a month's nakladnoys (cancelled ones are left out). */
export interface SalesOverview {
  sales: number;
  packs: number;
  m3: number;
  tons: number;
  amount: number | null;
  byProduct: SalesShare[];
  /** The biggest buyers by volume. */
  byCustomer: SalesShare[];
}

const TOP_CUSTOMERS = 5;

function addShare(shares: Map<string, SalesShare>, name: string, packs: number, m3: number, tons: number): void {
  const share = shares.get(name) ?? { name, packs: 0, m3: 0, tons: 0 };
  shares.set(name, { name, packs: share.packs + packs, m3: share.m3 + m3, tons: share.tons + tons });
}

const byVolume = (shares: Map<string, SalesShare>): SalesShare[] => [...shares.values()].sort((a, b) => b.m3 - a.m3);

export async function salesOverview(year: number, month: number): Promise<SalesOverview> {
  const docs = await Sale.find({ year, month, status: 'active' }).lean();
  const views = await viewsOf(docs);
  const products = new Map<string, SalesShare>();
  const customers = new Map<string, SalesShare>();
  for (const sale of views) {
    addShare(customers, sale.customer, sale.totals.packs, sale.totals.m3, sale.totals.tons);
    for (const line of sale.lines) addShare(products, line.name, line.packs, line.m3, line.tons);
  }
  const amounts = views.map((s) => s.totals.amount).filter((a): a is number => a !== null);
  return {
    sales: views.length,
    packs: views.reduce((acc, s) => acc + s.totals.packs, 0),
    m3: views.reduce((acc, s) => acc + s.totals.m3, 0),
    tons: views.reduce((acc, s) => acc + s.totals.tons, 0),
    amount: amounts.length ? amounts.reduce((acc, a) => acc + a, 0) : null,
    byProduct: byVolume(products),
    byCustomer: byVolume(customers).slice(0, TOP_CUSTOMERS),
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
  if (short.length) throw new AppError('CONFLICT', `Omborda yetarli tayyor mahsulot yo'q. ${short.join('; ')}`).withKey('srv.sale.noStock', { items: short.join('; ') });
}

/** The seller of the most recently written nakladnoy: the next one starts with it. The plant's own block until one is written. */
export async function lastSeller(): Promise<{ name: string; address: string }> {
  const last = await Sale.findOne({ sellerName: { $ne: '' } }, { sellerName: 1, sellerAddress: 1 }).sort({ updatedAt: -1 }).lean();
  return last?.sellerName ? { name: last.sellerName, address: last.sellerAddress ?? '' } : { name: SELLER.name, address: SELLER.address };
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
  const grouped: Record<LookupKind, { value: string; extra: string }[]> = { customer: [], transport: [], vehicle: [], driver: [], guard: [], receiver: [], keeper: [], seller: [] };
  for (const row of rows) grouped[row.kind as LookupKind]?.push({ value: row.value, extra: row.extra ?? '' });
  for (const list of Object.values(grouped)) list.sort((a, b) => a.value.localeCompare(b.value));
  return grouped;
}
