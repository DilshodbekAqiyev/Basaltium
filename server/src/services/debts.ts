// Customer debts: what each customer was sold (active nakladnoys with prices) less what they paid.
import { customerDebt } from '../domain/operations.js';
import { Sale } from '../models/Sale.js';
import { Payment } from '../models/Operations.js';
import { viewsOf } from './sales.js';

export interface CustomerBalance {
  customer: string;
  /** Total of the customer's active sales that have a price. */
  sold: number;
  paid: number;
  /** sold − paid; negative = paid ahead. */
  debt: number;
  /** Sales of this customer that have no price yet: their amount is not in `sold`. */
  unpriced: number;
  lastSaleDate: string | null;
  lastPaymentDate: string | null;
}

/** Customers are matched by name without case or surrounding spaces, so "ABC" and "abc " are one customer. */
const keyOf = (name: string): string => name.trim().toLowerCase();

export async function customerBalances(): Promise<CustomerBalance[]> {
  const [sales, payments] = await Promise.all([Sale.find({ status: 'active' }).lean(), Payment.find().lean()]);
  const views = await viewsOf(sales);
  const table = new Map<string, CustomerBalance>();
  const row = (name: string): CustomerBalance => {
    const key = keyOf(name);
    const existing = table.get(key);
    if (existing) return existing;
    const created: CustomerBalance = { customer: name.trim(), sold: 0, paid: 0, debt: 0, unpriced: 0, lastSaleDate: null, lastPaymentDate: null };
    table.set(key, created);
    return created;
  };
  for (const sale of views) {
    const entry = row(sale.customer);
    if (sale.totals.amount === null) entry.unpriced += 1;
    else entry.sold += sale.totals.amount;
    if (entry.lastSaleDate === null || sale.date > entry.lastSaleDate) entry.lastSaleDate = sale.date;
  }
  for (const payment of payments) {
    const entry = row(payment.customer);
    entry.paid += payment.amount;
    if (entry.lastPaymentDate === null || payment.date > entry.lastPaymentDate) entry.lastPaymentDate = payment.date;
  }
  return [...table.values()].map((e) => ({ ...e, debt: customerDebt(e.sold, e.paid) })).sort((a, b) => b.debt - a.debt || a.customer.localeCompare(b.customer));
}
