// End-to-end API test against a throwaway MongoDB (mongodb-memory-server).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

before(async () => {
  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('basaltium-test');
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
  async call<T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T; error?: { code: string; message: string } }> {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('json')) return { status: res.status, data: (await res.arrayBuffer()) as T };
    const json = (await res.json()) as { data: T; error?: { code: string; message: string } };
    return { status: res.status, data: json.data, error: json.error };
  }
}

test('auth, roles, brigade isolation, warehouse, lock and export', async () => {
  const anon = new Client();
  assert.equal((await anon.call('GET', '/catalog')).status, 401);

  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'wrong' })).status, 401);
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);

  const catalog = await admin.call<{ raws: { id: string; name: string }[]; products: { id: string }[] }>('GET', '/catalog');
  assert.equal(catalog.data.raws.length, 17);
  assert.equal(catalog.data.products.length, 11);
  const rawId = catalog.data.raws[0].id;
  const productId = catalog.data.products[0].id;

  for (const b of [1, 2]) {
    const created = await admin.call('POST', '/users', { username: `brig${b}`, fullName: `Brigadir ${b}`, password: 'secret12', role: 'brigadier', brigade: b });
    assert.equal(created.status, 201);
  }
  assert.equal((await admin.call('POST', '/users', { username: 'brig1', fullName: 'Takror Brigadir', password: 'secret12', role: 'brigadier', brigade: 1 })).status, 409);

  const b1 = new Client();
  assert.equal((await b1.call('POST', '/auth/login', { username: 'brig1', password: 'secret12' })).status, 200);
  assert.equal((await b1.call('GET', '/users')).status, 403);

  const date = '2026-11-05';
  const own = await b1.call<{ canEdit: boolean; product_out: Record<string, number> }>('PUT', '/shift-reports', {
    date, shift: 'day', brigade: 1, raw_use: { [rawId]: 1500 }, product_out: { [productId]: 12 },
  });
  assert.equal(own.status, 200, JSON.stringify(own.error));
  assert.equal(own.data.product_out[productId], 12);

  const foreign = await b1.call('PUT', '/shift-reports', { date, shift: 'night', brigade: 2, raw_use: {}, product_out: { [productId]: 3 } });
  assert.equal(foreign.status, 403, 'brigade 1 must not edit brigade 2');
  assert.equal((await b1.call('PUT', '/warehouse', { date, raw_in: { [rawId]: 10 }, product_sale: {} })).status, 403);

  const view = await b1.call<{ canEdit: boolean }>('GET', `/shift-reports?date=${date}&shift=night&brigade=2`);
  assert.equal(view.status, 200);
  assert.equal(view.data.canEdit, false);

  // Schedule binds shifts to brigades: brigade 1 cannot fill a shift scheduled for brigade 2.
  await admin.call('PUT', '/schedule', { assignments: [{ date: '2026-11-06', shift: 'day', brigade: 2 }] });
  assert.equal((await b1.call('PUT', '/shift-reports', { date: '2026-11-06', shift: 'day', brigade: 1, raw_use: {}, product_out: { [productId]: 1 } })).status, 403);

  assert.equal((await admin.call('PUT', '/warehouse', { date, raw_in: { [rawId]: 5000 }, product_sale: { [productId]: 2 } })).status, 200);
  assert.equal((await admin.call('PUT', '/periods/2026/11/openings', { rawOpening: { [rawId]: 100 }, productOpening: {} })).status, 200);

  const report = await admin.call<{ rawSections: { rows: { item: { id: string }; total: number; incoming: number; closing: number }[] }[] }>('GET', '/reports/2026/11');
  const row = report.data.rawSections[0].rows.find((r) => r.item.id === rawId)!;
  assert.deepEqual([row.total, row.incoming, row.closing], [1500, 5000, 100 + 5000 - 1500]);

  // December opening is carried from November closing.
  const dec = await admin.call<{ rawOpeningAuto: Record<string, number> }>('GET', '/periods/2026/12');
  assert.equal(dec.data.rawOpeningAuto[rawId], 3600);

  const generated = await admin.call<{ assignments: unknown[] }>('POST', '/schedule/generate', { year: 2026, month: 11, pattern: '2-2-4', anchorDate: '2026-11-01', order: [1, 2, 3, 4] });
  assert.equal(generated.data.assignments.length, 60);

  assert.equal((await admin.call('POST', '/periods/2026/11/lock', { locked: true })).status, 200);
  const lockedWrite = await admin.call('PUT', '/shift-reports', { date, shift: 'day', brigade: 1, raw_use: {}, product_out: { [productId]: 1 } });
  assert.equal(lockedWrite.status, 409);

  const file = await admin.call<ArrayBuffer>('GET', '/reports/2026/11/export');
  assert.equal(file.status, 200);
  assert.equal(Buffer.from(file.data).subarray(0, 2).toString(), 'PK', 'xlsx is a zip');

  const dashboard = await admin.call<{ producedPacks: number; brigades: { packs: number }[] }>('GET', '/dashboard?year=2026&month=11');
  assert.equal(dashboard.data.producedPacks, 12);
  assert.equal(dashboard.data.brigades[0].packs, 12);

  const auditLog = await admin.call<unknown[]>('GET', '/audit?limit=5');
  assert.equal(auditLog.data.length, 5);
  assert.equal((await b1.call('GET', '/audit')).status, 403);

  // PATCH keeps fields that were not sent (no defaults re-applied).
  const allocated = catalog.data.raws[0] as unknown as { id: string; norm: number; allocate: boolean };
  const renamed = await admin.call<{ name: string; norm: number; allocate: boolean }>('PATCH', `/catalog/raws/${allocated.id}`, { name: 'Базальт (янги)' });
  assert.equal(renamed.status, 200);
  assert.deepEqual([renamed.data.name, renamed.data.norm, renamed.data.allocate], ['Базальт (янги)', 1250, true]);

  // A password reset by the superadmin revokes the brigadier's existing session.
  const users = await admin.call<{ id: string; username: string }[]>('GET', '/users');
  const brig1 = users.data.find((u) => u.username === 'brig1')!;
  assert.equal((await admin.call('PATCH', `/users/${brig1.id.toUpperCase()}`, { password: 'newsecret1' })).status, 200);
  assert.equal((await b1.call('GET', '/auth/me')).status, 401);

  // Superadmin cannot deactivate themselves, even with an upper-case id.
  const me = await admin.call<{ user: { id: string } }>('GET', '/auth/me');
  assert.equal((await admin.call('PATCH', `/users/${me.data.user.id.toUpperCase()}`, { active: false })).status, 409);

  assert.equal((await admin.call('POST', '/auth/logout')).status, 200);
  assert.equal((await admin.call('GET', '/auth/me')).status, 401);
});

test('shared product grades: brigadiers create, duplicates return the existing grade', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  assert.equal((await admin.call('POST', '/users', { username: 'brig3', fullName: 'Brigadir 3', password: 'secret12', role: 'brigadier', brigade: 3 })).status, 201);
  const brig = new Client();
  assert.equal((await brig.call('POST', '/auth/login', { username: 'brig3', password: 'secret12' })).status, 200);

  type Product = { id: string; name: string; section: string; active: boolean };
  const spec = { density: 65, length: 1200, width: 600, thickness: 50, perPack: 8 };
  const created = await brig.call<Product>('POST', '/catalog/products', spec);
  assert.equal(created.status, 201, JSON.stringify(created.error));
  assert.equal(created.data.name, 'П-65 (1200*600*50)', 'blank name gets the workbook auto name');
  assert.equal(created.data.section, 'main');

  const again = await admin.call<Product>('POST', '/catalog/products', { ...spec, name: 'Boshqa nom' });
  assert.equal(again.status, 200, 'same dimensions return the existing grade');
  assert.equal(again.data.id, created.data.id);

  const nk = await brig.call<Product>('POST', '/catalog/products', { ...spec, section: 'nk', name: '  ' });
  assert.equal(nk.status, 201);
  assert.equal(nk.data.name, 'П-65 (1200*600*50) (нк)');

  // Two simultaneous creates of one grade still end with a single product.
  const racing = { ...spec, density: 66 };
  const [r1, r2] = await Promise.all([brig.call<Product>('POST', '/catalog/products', racing), admin.call<Product>('POST', '/catalog/products', racing)]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 201]);
  assert.equal(r1.data.id, r2.data.id);

  assert.equal((await brig.call('POST', '/catalog/products', { ...spec, density: 0 })).status, 400);
  assert.equal((await brig.call('PATCH', `/catalog/products/${created.data.id}`, { name: 'X' })).status, 403);
  assert.equal((await brig.call('DELETE', `/catalog/products/${created.data.id}`)).status, 403);
  assert.equal((await brig.call('PUT', '/catalog/products/reorder', { ids: [created.data.id] })).status, 403);
  assert.equal((await brig.call('POST', '/catalog/raws', { name: 'X', unit: 'кг', section: 'stone' })).status, 403);

  // A grade created mid-shift can be saved, and a cleared value (null) removes the entry.
  const date = '2026-12-02';
  await admin.call('PUT', '/schedule', { assignments: [{ date, shift: 'day', brigade: 3 }] });
  const saved = await admin.call<{ product_out: Record<string, number> }>('PUT', '/shift-reports', { date, shift: 'day', brigade: 3, raw_use: {}, product_out: { [created.data.id]: 4 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));
  assert.equal(saved.data.product_out[created.data.id], 4);
  const cleared = await admin.call<{ product_out: Record<string, number> }>('PUT', '/shift-reports', { date, shift: 'day', brigade: 3, raw_use: {}, product_out: { [created.data.id]: null } });
  assert.equal(cleared.data.product_out[created.data.id], undefined);

  const audits = await admin.call<{ action: string; entity: string }[]>('GET', '/audit?limit=50');
  assert.ok(audits.data.some((a) => a.action === 'create' && a.entity === 'product'));
});
