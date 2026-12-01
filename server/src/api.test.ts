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

/** Cell values of every sheet, so two exports can be compared regardless of zip timestamps. */
async function workbookValues(data: ArrayBuffer): Promise<unknown[]> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(data) as unknown as ArrayBuffer);
  return wb.worksheets.map((ws) => {
    const cells: unknown[] = [ws.name];
    ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => cells.push([cell.address, cell.value])));
    return cells;
  });
}

test('test brigades: added by superadmin, usable by their brigadier, excluded from every common total', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  type Brigade = { number: number; name: string; brigadierName: string; code: string; active: boolean; test: boolean };
  type Settings = { brigades: Brigade[]; warehouse: unknown; texts: unknown };
  const settings = (await admin.call<Settings>('GET', '/settings')).data;
  assert.deepEqual(settings.brigades.map((b) => [b.number, b.active, b.test]), [[1, true, false], [2, true, false], [3, true, false], [4, true, false]]);

  const test5 = { number: 5, name: 'Test brigada', brigadierName: '', code: 'Т', active: true };
  const added = await admin.call<Settings>('PUT', '/settings', { ...settings, brigades: [...settings.brigades, test5] });
  assert.equal(added.status, 200, JSON.stringify(added.error));
  assert.deepEqual(added.data.brigades.at(-1), { ...test5, test: true });

  // Core brigades can be neither removed nor deactivated; brigadiers cannot change settings.
  assert.equal((await admin.call('PUT', '/settings', { ...added.data, brigades: added.data.brigades.slice(1) })).status, 400);
  const coreOff = added.data.brigades.map((b) => (b.number === 2 ? { ...b, active: false } : b));
  assert.equal((await admin.call('PUT', '/settings', { ...added.data, brigades: coreOff })).status, 400);

  // Users can be assigned to a configured brigade only.
  assert.equal((await admin.call('POST', '/users', { username: 'brig6', fullName: 'Brigadir 6', password: 'secret12', role: 'brigadier', brigade: 6 })).status, 400);
  assert.equal((await admin.call('POST', '/users', { username: 'brig5', fullName: 'Test Brigadir', password: 'secret12', role: 'brigadier', brigade: 5 })).status, 201);
  const b5 = new Client();
  assert.equal((await b5.call('POST', '/auth/login', { username: 'brig5', password: 'secret12' })).status, 200);
  const b2 = new Client();
  assert.equal((await b2.call('POST', '/auth/login', { username: 'brig2', password: 'secret12' })).status, 200);
  assert.equal((await b5.call('PUT', '/settings', { ...added.data, brigades: settings.brigades })).status, 403);

  const catalog = (await admin.call<{ raws: { id: string }[]; products: { id: string }[] }>('GET', '/catalog')).data;
  const [rawId, productId] = [catalog.raws[0].id, catalog.products[0].id];
  const before = {
    report: (await admin.call('GET', '/reports/2026/10')).data,
    next: (await admin.call('GET', '/periods/2026/11')).data,
    dashboard: (await admin.call('GET', '/dashboard?year=2026&month=10')).data,
    excel: await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export')).data),
  };

  // A grade added by a test brigadier is test-only: hidden from core brigadiers and from common reports.
  const gradeSpec = { density: 55, length: 1200, width: 600, thickness: 50, perPack: 8 };
  const grade = await b5.call<{ id: string; testOnly: boolean }>('POST', '/catalog/products', gradeSpec);
  assert.equal(grade.status, 201);
  assert.equal(grade.data.testOnly, true);
  const idsOf = (c: { data: { products: { id: string }[] } }) => c.data.products.map((p) => p.id);
  assert.ok(idsOf(await b5.call('GET', '/catalog')).includes(grade.data.id));
  assert.ok(!idsOf(await b2.call('GET', '/catalog')).includes(grade.data.id));
  assert.deepEqual((await admin.call('GET', '/reports/2026/10')).data, before.report);
  assert.deepEqual(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export')).data), before.excel);
  // A core shift cannot carry a test-only grade.
  assert.equal((await admin.call('PUT', '/shift-reports', { date: '2026-10-09', shift: 'day', brigade: 1, raw_use: {}, product_out: { [grade.data.id]: 1 } })).status, 400);

  // Common data is closed to the test brigadier.
  for (const path of ['/reports/2026/10', '/reports/2026/10/export', '/dashboard?year=2026&month=10', '/periods/2026/11', '/warehouse?date=2026-10-10']) {
    assert.equal((await b5.call('GET', path)).status, 403, path);
  }
  assert.equal((await b2.call('GET', '/reports/2026/10')).status, 200, 'core brigadiers still see the report');

  // The test brigadier works end to end: a shift that is scheduled for brigade 1 is still open to
  // a test brigade (never scheduled), the brigadier's own grade is used, and the shift appears in history.
  const date = '2026-10-10';
  await admin.call('PUT', '/schedule', { assignments: [{ date, shift: 'day', brigade: 1 }] });
  const saved = await b5.call<{ canEdit: boolean; product_out: Record<string, number> }>('PUT', '/shift-reports', {
    date, shift: 'day', brigade: 5, raw_use: { [rawId]: 900 }, product_out: { [productId]: 7, [grade.data.id]: 3 },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));
  assert.equal(saved.data.canEdit, true);
  assert.equal(saved.data.product_out[productId], 7);
  const history = await b5.call<{ brigade: number; packs: number }[]>('GET', '/shift-reports/list?year=2026&month=10');
  assert.deepEqual(history.data.map((s) => [s.brigade, s.packs]), [[5, 10]]);

  // Isolation both ways; a core brigadier's history does not list test shifts.
  assert.equal((await b5.call('GET', `/shift-reports?date=${date}&shift=day&brigade=1`)).status, 403);
  assert.equal((await b5.call('PUT', '/shift-reports', { date, shift: 'day', brigade: 1, raw_use: {}, product_out: { [productId]: 1 } })).status, 403);
  assert.equal((await b5.call('GET', '/shift-reports/list?year=2026&month=10&brigade=1')).status, 403);
  assert.equal((await b2.call('GET', `/shift-reports?date=${date}&shift=day&brigade=5`)).status, 403);
  const coreHistory = await b2.call<{ brigade: number }[]>('GET', '/shift-reports/list?year=2026&month=10');
  assert.ok(coreHistory.data.every((s) => s.brigade !== 5));
  const adminHistory = await admin.call<{ brigade: number }[]>('GET', '/shift-reports/list?year=2026&month=10&brigade=5');
  assert.equal(adminHistory.data.length, 1);

  // Monthly report, next month's carried stock, dashboard and Excel are exactly as before.
  assert.deepEqual((await admin.call('GET', '/reports/2026/10')).data, before.report);
  assert.deepEqual((await admin.call('GET', '/periods/2026/11')).data, before.next);
  assert.deepEqual((await admin.call('GET', '/dashboard?year=2026&month=10')).data, before.dashboard);
  assert.deepEqual(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export')).data), before.excel);

  // A test brigade with data cannot be removed, only deactivated; then it accepts no entries.
  assert.equal((await admin.call('PUT', '/settings', { ...added.data, brigades: settings.brigades })).status, 409);
  const off = added.data.brigades.map((b) => (b.number === 5 ? { ...b, active: false } : b));
  assert.equal((await admin.call('PUT', '/settings', { ...added.data, brigades: off })).status, 200);
  assert.equal((await b5.call('PUT', '/shift-reports', { date, shift: 'day', brigade: 5, raw_use: {}, product_out: { [productId]: 1 } })).status, 409);
  assert.equal((await b5.call('GET', `/shift-reports?date=${date}&shift=day&brigade=5`)).status, 200, 'history stays readable');

  // A core user adding the same grade promotes the test-only one instead of duplicating it.
  const promoted = await admin.call<{ id: string; testOnly: boolean }>('POST', '/catalog/products', gradeSpec);
  assert.equal(promoted.status, 200);
  assert.deepEqual([promoted.data.id, promoted.data.testOnly], [grade.data.id, false]);
  assert.ok(idsOf(await b2.call('GET', '/catalog')).includes(grade.data.id));
});

test('settings save is refused when another admin saved in between', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  type Settings = { revision: number; texts: { lineName: string } };
  const loaded = (await admin.call<Settings>('GET', '/settings')).data;
  const first = await admin.call<Settings>('PUT', '/settings', { ...loaded, texts: { ...loaded.texts, lineName: 'Birinchi' } });
  assert.equal(first.status, 200, JSON.stringify(first.error));
  assert.equal(first.data.revision, loaded.revision + 1);
  const stale = await admin.call('PUT', '/settings', { ...loaded, texts: { ...loaded.texts, lineName: 'Ikkinchi' } });
  assert.equal(stale.status, 409);
  assert.equal((await admin.call<Settings>('GET', '/settings')).data.texts.lineName, 'Birinchi');
  assert.equal((await admin.call('PUT', '/settings', { ...first.data, texts: { ...first.data.texts, lineName: 'Ikkinchi' } })).status, 200);
});
