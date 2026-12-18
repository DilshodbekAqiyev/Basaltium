// The production plan, downtime log, scrap log and customer debts: who sees and writes what, and the figures they add up to.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { customerDebt, planProgress } from './domain/operations.js';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

before(async () => {
  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('basaltium-operations-test');
  process.env.SUPERADMIN_PASSWORD = 'admin-pass-123';
  const { createApp } = await import('./app.js');
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  server?.close();
  const { disconnectDb } = await import('./db.js');
  await disconnectDb();
  await mongo?.stop();
});

class Client {
  cookie = '';
  async call<T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.cookie) headers.cookie = this.cookie;
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const json = (await res.json()) as { data: T };
    return { status: res.status, data: json.data };
  }
}

async function signedIn(username: string, password: string): Promise<Client> {
  const client = new Client();
  assert.equal((await client.call('POST', '/auth/login', { username, password })).status, 200);
  return client;
}

async function user(admin: Client, username: string, role: string, brigade?: number): Promise<Client> {
  assert.equal((await admin.call('POST', '/users', { username, fullName: username, password: 'secret12', role, ...(brigade ? { brigade } : {}) })).status, 201);
  return signedIn(username, 'secret12');
}

test('plan progress and customer debt arithmetic', () => {
  const mid = planProgress(1000, 300, 10, 30);
  assert.equal(mid.percent, 30);
  assert.equal(mid.forecastTons, 900);
  assert.equal(planProgress(null, 300, 10, 30).percent, null, 'no plan, no percentage');
  assert.equal(planProgress(1000, 0, 10, 30).forecastTons, null, 'no production, no forecast');
  assert.equal(planProgress(1000, 300, 0, 30).forecastTons, null, 'a month that has not started has no forecast');
  assert.equal(planProgress(1000, 300, 99, 30).daysElapsed, 30, 'days are capped at the month length');
  assert.equal(customerDebt(1_000, 400), 600);
  assert.equal(customerDebt(1_000, 1_500), -500, 'paid ahead is negative');
});

test('production plan: the director sets it, brigadiers do not see it, progress follows the reported output', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const director = await user(admin, 'dir-plan', 'director');
  const brigadier = await user(admin, 'brig-plan', 'brigadier', 3);
  type Plan = { planTons: number | null; actualTons: number; percent: number | null };

  assert.equal((await brigadier.call('GET', '/plan?year=2028&month=9')).status, 403, 'hidden from brigadiers by default');
  const empty = await director.call<Plan>('GET', '/plan?year=2028&month=9');
  assert.equal(empty.status, 200);
  assert.equal(empty.data.planTons, null);
  assert.equal(empty.data.percent, null);

  assert.equal((await director.call('PUT', '/plan', { year: 2028, month: 9, tons: -1 })).status, 400);
  const saved = await director.call<Plan>('PUT', '/plan', { year: 2028, month: 9, tons: 500 });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.planTons, 500);

  const created = await admin.call<{ id: string }>('POST', '/catalog/products', { density: 71, length: 1200, width: 600, thickness: 50, perPack: 8 });
  assert.ok(created.status === 200 || created.status === 201);
  assert.equal((await admin.call('PUT', '/shift-reports', { date: '2028-09-03', shift: 'day', brigade: 1, raw_use: {}, product_out: { [created.data.id]: 10 } })).status, 200);
  const after = await director.call<Plan>('GET', '/plan?year=2028&month=9');
  assert.ok(after.data.actualTons > 0, 'the reported output counts');
  assert.ok(Math.abs((after.data.percent ?? 0) - (after.data.actualTons / 500) * 100) < 1e-9);
});

test('downtime: a brigadier writes only for the own brigade and sees only its rows; the director sees all with totals', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const brig3 = await user(admin, 'brig-d3', 'brigadier', 3);
  const brig4 = await user(admin, 'brig-d4', 'brigadier', 4);
  const director = await user(admin, 'dir-down', 'director');
  type Downtimes = { totalMinutes: number; byReason: { reason: string; minutes: number }[]; items: { id: string; brigade: number }[] };
  const row = (brigade: number, minutes: number, reason = 'equipment') => ({ date: '2028-09-04', shift: 'day', brigade, minutes, reason, note: '' });

  assert.equal((await brig3.call('POST', '/downtime', row(3, 45))).status, 201);
  assert.equal((await brig3.call('POST', '/downtime', row(4, 30))).status, 403, 'not for another brigade');
  assert.equal((await brig3.call('POST', '/downtime', row(3, 0))).status, 400);
  assert.equal((await brig3.call('POST', '/downtime', row(3, 900))).status, 400, 'longer than a shift');
  assert.equal((await brig3.call('POST', '/downtime', row(3, 20, 'unknown'))).status, 400);
  assert.equal((await brig4.call('POST', '/downtime', row(4, 15, 'power'))).status, 201);

  const own = await brig3.call<Downtimes>('GET', '/downtime?year=2028&month=9');
  assert.deepEqual(own.data.items.map((i) => i.brigade), [3]);
  assert.equal(own.data.totalMinutes, 45);

  const all = await director.call<Downtimes>('GET', '/downtime?year=2028&month=9');
  assert.equal(all.data.totalMinutes, 60);
  assert.deepEqual(all.data.byReason.map((r) => [r.reason, r.minutes]), [['equipment', 45], ['power', 15]]);

  const theirs = all.data.items.find((i) => i.brigade === 4)!;
  assert.equal((await brig3.call('DELETE', `/downtime/${theirs.id}`)).status, 403, 'brigadiers cannot delete at all');
  assert.equal((await director.call('DELETE', `/downtime/${theirs.id}`)).status, 200);
  assert.equal((await director.call<Downtimes>('GET', '/downtime?year=2028&month=9')).data.totalMinutes, 45);
});

test('scrap: needs a real grade, is scoped by brigade and totals per reason', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const brigadier = await user(admin, 'brig-s3', 'brigadier', 3);
  const director = await user(admin, 'dir-scrap', 'director');
  const product = (await admin.call<{ id: string }>('POST', '/catalog/products', { density: 72, length: 1200, width: 600, thickness: 50, perPack: 8 })).data.id;
  type Scraps = { totalPacks: number; byReason: { reason: string; packs: number }[]; items: { productName: string; brigade: number }[] };
  const row = (extra: Record<string, unknown> = {}) => ({ date: '2028-09-05', shift: 'night', brigade: 3, product, packs: 2, reason: 'crack', note: '', ...extra });

  assert.equal((await brigadier.call('POST', '/scrap', row())).status, 201);
  assert.equal((await brigadier.call('POST', '/scrap', row({ product: 'a'.repeat(24) }))).status, 400, 'unknown grade');
  assert.equal((await brigadier.call('POST', '/scrap', row({ packs: 0 }))).status, 400);
  assert.equal((await brigadier.call('POST', '/scrap', row({ brigade: 2 }))).status, 403);
  assert.equal((await director.call('POST', '/scrap', row({ brigade: 2, packs: 1, reason: 'chip' }))).status, 201, 'the director records for any brigade');

  const own = await brigadier.call<Scraps>('GET', '/scrap?year=2028&month=9');
  assert.equal(own.data.totalPacks, 2);
  const all = await director.call<Scraps>('GET', '/scrap?year=2028&month=9');
  assert.equal(all.data.totalPacks, 3);
  assert.deepEqual(all.data.byReason.map((r) => [r.reason, r.packs]), [['crack', 2], ['chip', 1]]);
  assert.ok(all.data.items.every((i) => i.productName !== '?'));
});

test('debts: sales less payments per customer; hidden from brigadiers; payments are added and removed by the sales role', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const brigadier = await user(admin, 'brig-debt', 'brigadier', 3);
  const sales = await user(admin, 'sales-debt', 'sales');
  const product = (await admin.call<{ id: string }>('POST', '/catalog/products', { density: 73, length: 1200, width: 600, thickness: 50, perPack: 8 })).data.id;
  assert.equal((await admin.call('PUT', '/shift-reports', { date: '2028-10-03', shift: 'day', brigade: 1, raw_use: {}, product_out: { [product]: 20 } })).status, 200);
  const sale = await admin.call<{ totals: { amount: number } }>('POST', '/sales', { date: '2028-10-04', customer: 'QARZ MCHJ', lines: [{ product, packs: 5, price: 1_000_000 }] });
  assert.equal(sale.status, 200, JSON.stringify(sale.data));
  const sold = sale.data.totals.amount;
  assert.ok(sold > 0);
  type Debts = { totalDebt: number; customers: { customer: string; sold: number; paid: number; debt: number }[] };

  assert.equal((await brigadier.call('GET', '/debts')).status, 403);
  const before = await sales.call<Debts>('GET', '/debts');
  assert.equal(before.status, 200);
  assert.deepEqual(before.data.customers.find((c) => c.customer === 'QARZ MCHJ'), { ...before.data.customers.find((c) => c.customer === 'QARZ MCHJ')!, sold, paid: 0, debt: sold });

  assert.equal((await sales.call('POST', '/debts/payments', { customer: 'QARZ MCHJ', date: '2028-10-06', amount: 0 })).status, 400);
  const paid = await sales.call<{ id: string }>('POST', '/debts/payments', { customer: 'qarz mchj ', date: '2028-10-06', amount: 1_000 });
  assert.equal(paid.status, 201);
  const after = await sales.call<Debts>('GET', '/debts');
  const line = after.data.customers.find((c) => c.customer.toLowerCase() === 'qarz mchj')!;
  assert.equal(line.paid, 1_000, 'the customer name matches without case or spaces');
  assert.equal(line.debt, sold - 1_000);

  const list = await sales.call<{ items: { id: string; amount: number }[] }>('GET', '/debts/payments?customer=QARZ%20MCHJ');
  assert.deepEqual(list.data.items.map((i) => i.amount), [1_000]);
  assert.equal((await sales.call('DELETE', `/debts/payments/${paid.data.id}`)).status, 200);
  assert.equal((await sales.call<Debts>('GET', '/debts')).data.customers.find((c) => c.customer === 'QARZ MCHJ')!.debt, sold);
});
