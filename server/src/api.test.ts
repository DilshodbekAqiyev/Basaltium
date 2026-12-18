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
  async call<T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T; error?: { code: string; message: string; messageKey?: string } }> {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('json')) return { status: res.status, data: (await res.arrayBuffer()) as T };
    const json = (await res.json()) as { data: T; error?: { code: string; message: string; messageKey?: string } };
    return { status: res.status, data: json.data, error: json.error };
  }
}

test('auth, roles, brigade isolation, warehouse, lock and export', async () => {
  const anon = new Client();
  assert.equal((await anon.call('GET', '/catalog')).status, 401);

  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'wrong' })).status, 401);
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);

  // The mobile app signs in with a header token: only a login that says so gets it, and it opens the API like the cookie.
  const loginWith = async (headers: Record<string, string>): Promise<string | undefined> => {
    const res = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }) });
    return ((await res.json()) as { data: { token?: string } }).data.token;
  };
  const mobileToken = await loginWith({ 'x-client': 'mobile' });
  assert.ok(mobileToken, 'the mobile login returns the token');
  assert.equal(await loginWith({}), undefined, 'a browser login never gets the token in the body');
  assert.equal((await fetch(`${base}/catalog`, { headers: { authorization: `Bearer ${mobileToken}` } })).status, 200);
  assert.equal((await fetch(`${base}/catalog`, { headers: { authorization: 'Bearer nonsense' } })).status, 401);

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
  // ... as the warehouse's suggestion only: the December report itself does not inherit November's leftovers.
  const decReport = await admin.call<{ rawSections: { rows: { item: { id: string }; closing: number }[] }[] }>('GET', '/reports/2026/12');
  assert.equal(decReport.data.rawSections.flatMap((x) => x.rows).find((r) => r.item.id === rawId)?.closing, 0);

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

  // Bulk norm edit: superadmin only, norms change, everything else stays.
  const chemical = catalog.data.raws[1] as unknown as { id: string; norm: number | null };
  const bulk = [{ id: allocated.id, norm: 1300 }, { id: chemical.id, norm: null }];
  assert.equal((await b1.call('PUT', '/catalog/raws/norms', { norms: bulk })).status, 403);
  const normed = await admin.call<{ id: string; norm: number | null; allocate: boolean }[]>('PUT', '/catalog/raws/norms', { norms: bulk });
  assert.equal(normed.status, 200);
  const afterBasalt = normed.data.find((r) => r.id === allocated.id)!;
  assert.deepEqual([afterBasalt.norm, afterBasalt.allocate], [1300, true]);
  assert.equal(normed.data.find((r) => r.id === chemical.id)!.norm, null);
  const united = await admin.call<{ id: string; unit: string; norm: number | null }[]>('PUT', '/catalog/raws/norms', { norms: [{ id: allocated.id, norm: 1300, unit: 'т' }] });
  assert.equal(united.data.find((r) => r.id === allocated.id)!.unit, 'т');
  assert.equal((await admin.call('PUT', '/catalog/raws/norms', { norms: [{ id: allocated.id, norm: 1300, unit: '  ' }] })).status, 400);
  assert.equal((await admin.call('PUT', '/catalog/raws/norms', { norms: [{ id: allocated.id, norm: -1 }] })).status, 400);
  assert.equal((await admin.call('PUT', '/catalog/raws/norms', { norms: [bulk[0], bulk[0]] })).status, 400);
  assert.equal((await admin.call('PUT', '/catalog/raws/norms', { norms: [{ id: '0'.repeat(24), norm: 1 }] })).status, 404);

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

  const again = await admin.call<Product>('POST', '/catalog/products', spec);
  assert.equal(again.status, 200, 'same dimensions and name return the existing grade');
  assert.equal(again.data.id, created.data.id);

  // A different name is a different marka even with identical dimensions (e.g. FACADE 100 next to П-100).
  const named = await brig.call<Product>('POST', '/catalog/products', { ...spec, name: 'FACADE 65 (1200*600*50)' });
  assert.equal(named.status, 201, JSON.stringify(named.error));
  assert.notEqual(named.data.id, created.data.id);
  assert.equal(named.data.name, 'FACADE 65 (1200*600*50)');
  const namedAgain = await admin.call<Product>('POST', '/catalog/products', { ...spec, name: ' FACADE 65 (1200*600*50) ' });
  assert.equal(namedAgain.status, 200);
  assert.equal(namedAgain.data.id, named.data.id);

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

test('hidden added brigades: added by superadmin, usable by their brigadier, excluded from every common total', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  type Brigade = { number: number; name: string; brigadierName: string; code: string; active: boolean; test: boolean };
  type Settings = { brigades: Brigade[]; warehouse: unknown; texts: unknown };
  const settings = (await admin.call<Settings>('GET', '/settings')).data;
  assert.deepEqual(settings.brigades.map((b) => [b.number, b.active, b.test]), [[1, true, false], [2, true, false], [3, true, false], [4, true, false]]);

  const test5 = { number: 5, name: 'Test brigada', brigadierName: '', code: 'Т', active: true };
  const added = await admin.call<Settings>('PUT', '/settings', { ...settings, brigades: [...settings.brigades, test5] });
  assert.equal(added.status, 200, JSON.stringify(added.error));
  assert.deepEqual(added.data.brigades.at(-1), { ...test5, showInReports: false, showInDashboard: false, texts: {}, test: true });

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

test('added brigades show in the in-app report and dashboard only when the superadmin opts in', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  type Brigade = { number: number; showInReports: boolean };
  type Settings = { revision: number; brigades: Brigade[] };
  // Settings saved before the flag existed: an added brigade without `showInReports` stays hidden.
  const { SettingsModel } = await import('./models/Period.js');
  await SettingsModel.updateOne({ key: 'main' }, { $unset: { 'data.brigades.$[b].showInReports': '' } }, { arrayFilters: [{ 'b.number': 5 }] });
  const migrated = (await admin.call<Settings>('GET', '/settings')).data;
  assert.deepEqual(migrated.brigades.map((b) => [b.number, b.showInReports]), [[1, true], [2, true], [3, true], [4, true], [5, false]]);

  // Re-open brigade 5 (deactivated earlier), still hidden: its brigadier stays sandboxed.
  const reopened = await admin.call<Settings>('PUT', '/settings', { ...migrated, brigades: migrated.brigades.map((b) => (b.number === 5 ? { ...b, active: true } : b)) });
  assert.equal(reopened.status, 200, JSON.stringify(reopened.error));
  const settings = reopened.data;
  const b5 = new Client();
  assert.equal((await b5.call('POST', '/auth/login', { username: 'brig5', password: 'secret12' })).status, 200);
  const productId = (await admin.call<{ products: { id: string }[] }>('GET', '/catalog')).data.products[1].id;
  const saved = await b5.call('PUT', '/shift-reports', { date: '2026-10-11', shift: 'day', brigade: 5, raw_use: {}, product_out: { [productId]: 2 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));
  const b2 = new Client();
  assert.equal((await b2.call('POST', '/auth/login', { username: 'brig2', password: 'secret12' })).status, 200);
  assert.equal((await b5.call('GET', '/reports/2026/10')).status, 403);
  assert.equal((await b5.call('GET', '/shift-reports?date=2026-10-10&shift=day&brigade=1')).status, 403);
  assert.equal((await b2.call('GET', '/shift-reports?date=2026-10-11&shift=day&brigade=5')).status, 403);

  type Report = Record<string, unknown> & { extraBrigades: { brigades: { number: number }[]; products: { item: { id: string }; produced: number }[]; raws: { total: number }[] } };
  type Dashboard = Record<string, unknown> & {
    extraBrigades: { number: number; packs: number; tons: number }[];
    producedTons: number;
    producedTonsWithExtras: number;
    daily: { extraByBrigade: number[] }[];
  };
  const core = <T extends Record<string, unknown>>(value: T, keys: string[]) => Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)));
  const hiddenReport = (await admin.call<Report>('GET', '/reports/2026/10')).data;
  const hiddenDashboard = (await admin.call<Dashboard>('GET', '/dashboard?year=2026&month=10')).data;
  const hiddenExcel = await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export')).data);
  assert.deepEqual(hiddenReport.extraBrigades.brigades, []);
  assert.deepEqual(hiddenDashboard.extraBrigades, []);
  assert.equal(hiddenDashboard.producedTonsWithExtras, hiddenDashboard.producedTons);

  // Only the superadmin toggles it, and only from the current revision.
  const show = settings.brigades.map((b) => (b.number === 5 ? { ...b, showInReports: true, showInDashboard: true } : b));
  assert.equal((await b2.call('PUT', '/settings', { ...settings, brigades: show })).status, 403);
  assert.equal((await admin.call('PUT', '/settings', { ...settings, revision: settings.revision - 1, brigades: show })).status, 409);
  const shown = await admin.call<Settings>('PUT', '/settings', { ...settings, brigades: show });
  assert.equal(shown.status, 200, JSON.stringify(shown.error));

  // Brigade 5 saved 7 + 3 packs and 900 of the first raw on 2026-10-10 (earlier test), 2 packs on 2026-10-11.
  const visibleReport = (await admin.call<Report>('GET', '/reports/2026/10')).data;
  assert.deepEqual(visibleReport.extraBrigades.brigades.map((b) => b.number), [5]);
  assert.deepEqual(visibleReport.extraBrigades.products.map((p) => p.produced).sort(), [2, 3, 7]);
  assert.deepEqual(visibleReport.extraBrigades.raws.map((r) => r.total), [900]);
  const visibleDashboard = (await admin.call<Dashboard>('GET', '/dashboard?year=2026&month=10')).data;
  assert.deepEqual(visibleDashboard.extraBrigades.map((b) => [b.number, b.packs]), [[5, 12]]);
  assert.ok(visibleDashboard.producedTonsWithExtras > visibleDashboard.producedTons);
  assert.ok(visibleDashboard.daily[9].extraByBrigade[0] > 0);

  // Core figures and Excel are identical whatever the flag says.
  assert.deepEqual(core(visibleReport, ['extraBrigades']), core(hiddenReport, ['extraBrigades']));
  const dashKeys = ['extraBrigades', 'producedTonsWithExtras', 'daily', 'current'];
  assert.deepEqual(core(visibleDashboard, dashKeys), core(hiddenDashboard, dashKeys));
  assert.deepEqual(
    visibleDashboard.daily.map((d) => core(d as Record<string, unknown>, ['extraByBrigade'])),
    hiddenDashboard.daily.map((d) => core(d as Record<string, unknown>, ['extraByBrigade'])),
  );
  assert.deepEqual(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export')).data), hiddenExcel);

  // Shown: the brigade reads like a core one both ways, and its new grades are ordinary.
  assert.equal((await b5.call('GET', '/reports/2026/10')).status, 200);
  assert.equal((await b5.call('GET', '/dashboard?year=2026&month=10')).status, 200);
  assert.equal((await b5.call('GET', '/shift-reports?date=2026-10-10&shift=day&brigade=1')).status, 200);
  assert.equal((await b2.call('GET', '/shift-reports?date=2026-10-11&shift=day&brigade=5')).status, 200);
  const b5History = await b5.call<{ brigade: number }[]>('GET', '/shift-reports/list?year=2026&month=11');
  assert.ok(b5History.data.some((s) => s.brigade !== 5), 'a shown brigade lists open brigades');
  const shownGrade = await b5.call<{ testOnly: boolean }>('POST', '/catalog/products', { density: 46, length: 1200, width: 600, thickness: 50, perPack: 8 });
  assert.deepEqual([shownGrade.status, shownGrade.data.testOnly], [201, false]);

  // Hidden again: sandboxed and excluded once more, but promoted grades stay ordinary.
  const hide = await admin.call<Settings>('PUT', '/settings', { ...shown.data, brigades: shown.data.brigades.map((b) => (b.number === 5 ? { ...b, showInReports: false, showInDashboard: false } : b)) });
  assert.equal(hide.status, 200, JSON.stringify(hide.error));
  assert.equal((await b5.call('GET', '/reports/2026/10')).status, 403);
  assert.equal((await b2.call('GET', '/shift-reports?date=2026-10-11&shift=day&brigade=5')).status, 403);
  assert.deepEqual((await admin.call<Report>('GET', '/reports/2026/10')).data.extraBrigades.brigades, []);

  // A test-only grade used by a hidden brigade becomes ordinary when the brigade is shown, and stays so.
  const ids = async (c: Client) => (await c.call<{ products: { id: string }[] }>('GET', '/catalog')).data.products.map((p) => p.id);
  const hiddenGrade = await b5.call<{ id: string; testOnly: boolean }>('POST', '/catalog/products', { density: 45, length: 1200, width: 600, thickness: 50, perPack: 8 });
  assert.deepEqual([hiddenGrade.status, hiddenGrade.data.testOnly], [201, true]);
  assert.equal((await b5.call('PUT', '/shift-reports', { date: '2026-10-12', shift: 'day', brigade: 5, raw_use: {}, product_out: { [hiddenGrade.data.id]: 1 } })).status, 200);
  assert.ok(!(await ids(b2)).includes(hiddenGrade.data.id));
  const reshow = await admin.call<Settings>('PUT', '/settings', { ...hide.data, brigades: hide.data.brigades.map((b) => (b.number === 5 ? { ...b, showInReports: true, showInDashboard: true } : b)) });
  assert.equal(reshow.status, 200);
  assert.ok((await ids(b2)).includes(hiddenGrade.data.id));
  const rehide = await admin.call('PUT', '/settings', { ...reshow.data, brigades: reshow.data.brigades.map((b) => (b.number === 5 ? { ...b, showInReports: false, showInDashboard: false } : b)) });
  assert.equal(rehide.status, 200);
  assert.ok((await ids(b2)).includes(hiddenGrade.data.id), 'hiding the brigade again does not hide the grade');

  // Report and dashboard are separate choices, for core brigades too; totals never change.
  type Dash = { producedTons: number; brigades: { number: number; shown: boolean }[]; extraBrigades: { number: number }[] };
  const baseline = (await admin.call<Dash>('GET', '/dashboard?year=2026&month=10')).data;
  const split = rehide.data as Settings & { brigades: (Brigade & { showInDashboard: boolean })[] };
  const splitSave = await admin.call<Settings>('PUT', '/settings', {
    ...split,
    brigades: split.brigades.map((b) => (b.number === 5 ? { ...b, showInDashboard: true } : b.number === 2 ? { ...b, showInDashboard: false } : b)),
  });
  assert.equal(splitSave.status, 200, JSON.stringify(splitSave.error));
  const splitDash = (await admin.call<Dash>('GET', '/dashboard?year=2026&month=10')).data;
  assert.deepEqual(splitDash.extraBrigades.map((b) => b.number), [5]);
  assert.deepEqual(splitDash.brigades.map((b) => [b.number, b.shown]), [[1, true], [2, false], [3, true], [4, true]]);
  assert.equal(splitDash.producedTons, baseline.producedTons);
  assert.deepEqual((await admin.call<Report>('GET', '/reports/2026/10')).data.extraBrigades.brigades, []);
  assert.equal((await b5.call('GET', '/dashboard?year=2026&month=10')).status, 200, 'shown on the dashboard alone opens the common pages');

  // Report texts: a brigade overrides only some fields; the export carries them when asked for that brigade.
  const withTexts = await admin.call<Settings>('PUT', '/settings', {
    ...splitSave.data,
    brigades: splitSave.data.brigades.map((b) => (b.number === 1 ? { ...b, texts: { lineName: 'LINE-OF-BRIGADE-ONE' } } : b)),
  });
  assert.equal(withTexts.status, 200, JSON.stringify(withTexts.error));
  const commonExcel = JSON.stringify(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export')).data));
  const oneExcel = JSON.stringify(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export?brigade=1')).data));
  const twoExcel = JSON.stringify(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export?brigade=2')).data));
  assert.ok(oneExcel.includes('LINE-OF-BRIGADE-ONE') && !commonExcel.includes('LINE-OF-BRIGADE-ONE'));
  assert.equal(twoExcel, commonExcel, 'a brigade without overrides exports the common texts');
  // An older client that omits `texts` keeps the stored overrides.
  const omitted = await admin.call<Settings>('PUT', '/settings', {
    ...withTexts.data,
    brigades: withTexts.data.brigades.map(({ texts: _texts, ...b }: Brigade & { texts?: unknown }) => b),
  });
  assert.equal(omitted.status, 200, JSON.stringify(omitted.error));
  assert.ok(JSON.stringify(await workbookValues((await admin.call<ArrayBuffer>('GET', '/reports/2026/10/export?brigade=1')).data)).includes('LINE-OF-BRIGADE-ONE'));
});

test('shift schedule exports to a print-ready workbook', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const put = await admin.call('PUT', '/schedule', {
    assignments: [
      { date: '2026-12-01', shift: 'day', brigade: 1 },
      { date: '2026-12-01', shift: 'night', brigade: 3 },
    ],
  });
  assert.equal(put.status, 200, JSON.stringify(put.error));
  const exported = await admin.call<ArrayBuffer>('GET', '/schedule/export?year=2026&month=12');
  assert.equal(exported.status, 200);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(exported.data) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  assert.match(String(ws.getCell('A1').value), /ишлаб чиқариш бригадаларининг 2026 йил декабр ойи иш графиги/);
  assert.equal(ws.getCell('B2').value, 1);
  assert.equal(ws.getCell('AF2').value, 31);
  assert.equal(ws.getCell('A3').value, '1- Бригада');
  assert.deepEqual([ws.getCell('B3').value, ws.getCell('B4').value, ws.getCell('B5').value, ws.getCell('B6').value], ['К', 'Д', 'Т', 'Д']);
  assert.deepEqual([ws.pageSetup.orientation, ws.pageSetup.fitToWidth], ['landscape', 1]);
  const brig = new Client();
  assert.equal((await brig.call('GET', '/schedule/export?year=2026&month=12')).status, 401);
});

test('one brigade raw-material sheet exports with its own quantities and print-ready layout', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const catalog = await admin.call<{ raws: { id: string; name: string }[]; products: { id: string }[] }>('GET', '/catalog');
  const rawId = catalog.data.raws[0].id;
  const productId = catalog.data.products[0].id;
  const saved = await admin.call('PUT', '/shift-reports', { date: '2026-09-10', shift: 'day', brigade: 2, raw_use: { [rawId]: 1000 }, product_out: { [productId]: 10 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));

  const sheet = await admin.call<{ title: string; rows: { kind: string; name: string; amount: number | string | null; perTon: number | string | null }[] }>(
    'GET',
    '/reports/2026/9/brigade-raw?brigade=2',
  );
  assert.equal(sheet.status, 200);
  assert.match(sheet.data.title, /2026-йил СЕНТЯБРЬ ойида ишлаб чиқариш учун сарфланган хом ашё миқдори/);
  const first = sheet.data.rows[0];
  assert.equal(first.name, catalog.data.raws[0].name);
  assert.equal(first.amount, 1000);
  assert.equal(typeof first.perTon, 'number');
  assert.ok(sheet.data.rows.some((r) => r.kind === 'subtotal'));
  const other = await admin.call<{ rows: { amount: unknown }[] }>('GET', '/reports/2026/9/brigade-raw?brigade=3');
  assert.equal(other.data.rows[0].amount, '-');
  assert.equal((await admin.call('GET', '/reports/2026/9/brigade-raw?brigade=7')).status, 400);

  const exported = await admin.call<ArrayBuffer>('GET', '/reports/2026/9/brigade-raw/export?brigade=2');
  assert.equal(exported.status, 200);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(exported.data) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('B4').value, 'ХОМ АШЁ НОМИ');
  assert.equal(ws.getCell('F5').value, 1000);
  assert.deepEqual([ws.pageSetup.orientation, ws.pageSetup.fitToWidth, ws.pageSetup.fitToHeight], ['portrait', 1, 1]);
  assert.equal((await new Client().call('GET', '/reports/2026/9/brigade-raw/export?brigade=2')).status, 401);
});

test('one brigade finished-products sheet lists only what that brigade produced', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const catalog = await admin.call<{ products: { id: string; name: string }[] }>('GET', '/catalog');
  const product = catalog.data.products[0];
  const saved = await admin.call('PUT', '/shift-reports', { date: '2026-09-11', shift: 'day', brigade: 2, raw_use: {}, product_out: { [product.id]: 10 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));

  type Sheet = { title: string; rows: { kind: string; name: string; packs: number }[] };
  const sheet = await admin.call<Sheet>('GET', '/reports/2026/9/brigade-product?brigade=2');
  assert.equal(sheet.status, 200);
  assert.match(sheet.data.title, /2-бригада 2026-йил Сентябрь ойида ишлаб чикарилган тайёр махсулотлар ХИСОБОТИ/);
  const first = sheet.data.rows[0];
  assert.equal(first.name, product.name);
  assert.ok(first.packs >= 10);
  assert.equal(sheet.data.rows[sheet.data.rows.length - 1].kind, 'total');
  const other = await admin.call<Sheet>('GET', '/reports/2026/9/brigade-product?brigade=4');
  assert.ok(other.data.rows.every((r) => r.name !== product.name));
  assert.equal((await admin.call('GET', '/reports/2026/9/brigade-product?brigade=7')).status, 400);

  const exported = await admin.call<ArrayBuffer>('GET', '/reports/2026/9/brigade-product/export?brigade=2');
  assert.equal(exported.status, 200);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(exported.data) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('B3').value, 'МАХСУЛОТ НОМИ ВА ЎЛЧАМЛАРИ');
  assert.equal(ws.getCell('B5').value, product.name);
  assert.deepEqual([ws.pageSetup.orientation, ws.pageSetup.scale], ['landscape', 100]);
  const { default: JSZip } = await import('jszip');
  const sheetXml = await (await JSZip.loadAsync(Buffer.from(exported.data))).file('xl/worksheets/sheet1.xml')!.async('string');
  assert.match(sheetXml, /<colBreaks count="1" manualBreakCount="1"><brk id="11" max="\d+" man="1"\/><\/colBreaks>/);
  assert.equal((await new Client().call('GET', '/reports/2026/9/brigade-product/export?brigade=2')).status, 401);
});

test('shift sheets: night shift shows both days, quantities and an Excel file with both sheets', async () => {
  const { shiftDateText } = await import('./export/shiftSheet.js');
  assert.equal(shiftDateText('2026-12-01', 'day'), '01.12.2026');
  assert.equal(shiftDateText('2026-12-01', 'night'), '01-02.12.2026');
  assert.equal(shiftDateText('2026-11-30', 'night'), '30.11-01.12.2026');
  assert.equal(shiftDateText('2026-12-31', 'night'), '31.12.2026-01.01.2027');

  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const catalog = await admin.call<{ raws: { id: string; name: string }[]; products: { id: string; name: string }[] }>('GET', '/catalog');
  const rawId = catalog.data.raws[0].id;
  const techWaste = catalog.data.raws.find((r) => r.name === 'Техник чиқинди (АТХОТ)');
  assert.ok(techWaste, 'the technical waste line is in the default catalog');
  const product = catalog.data.products[0];
  const saved = await admin.call('PUT', '/shift-reports', { date: '2026-10-01', shift: 'night', brigade: 2, raw_use: { [rawId]: 500, [techWaste.id]: 4350 }, product_out: { [product.id]: 10 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));

  type Sheet = { handoverTitle: string; chiefTitle: string; products: { name: string; packs: number; kg: number }[]; raws: { kind: string; name: string; amount: number | null; normSpan: number; norm: number | null }[]; extras: { name: string; unit: string; amount: number | null }[]; totals: { packs: number; tons: number } };
  const sheet = await admin.call<Sheet>('GET', '/shift-reports/sheet?date=2026-10-01&shift=night&brigade=2');
  assert.equal(sheet.status, 200);
  assert.match(sheet.data.handoverTitle, /Смена № 2 {2}Бригада № 2 {3}20:00 дан {2}08:00 гача {2}01-02\.10\.2026-йил/);
  assert.match(sheet.data.chiefTitle, /01-02\.10\.2026 йил\. {2}20:00 дан 08:00 гача/);
  assert.equal(sheet.data.products[0].name, product.name);
  assert.equal(sheet.data.products[0].packs, 10);
  assert.ok(sheet.data.products[0].kg > 0);
  assert.equal(sheet.data.totals.packs, 10);
  assert.equal(sheet.data.raws.find((r) => r.kind === 'item')?.amount, 500);
  // Materials with nothing entered stay on the sheet with an empty amount.
  assert.ok(sheet.data.raws.filter((r) => r.kind === 'item' && r.amount === null).length > 0);
  assert.ok(sheet.data.totals.tons > 0);
  // The technical waste is written under the products, not in the raw block, and stays out of the produced totals.
  assert.deepEqual(sheet.data.extras, [{ name: 'Техник чиқинди (АТХОТ)', unit: 'кг', amount: 4350 }]);
  assert.ok(!sheet.data.raws.some((r) => r.name.includes('АТХОТ')));
  // The stone materials share one norm: written once, spanning the rows below it, repeated on the subtotal.
  const [stoneFirst, ...rest] = sheet.data.raws;
  const covered = rest.findIndex((r) => r.normSpan !== 0);
  assert.equal(stoneFirst.normSpan, covered + 1);
  assert.equal(rest[covered].kind, 'subtotal');
  assert.equal(rest[covered].norm, stoneFirst.norm);

  const exported = await admin.call<ArrayBuffer>('GET', '/shift-reports/sheet/export?date=2026-10-01&shift=night&brigade=2');
  assert.equal(exported.status, 200);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(exported.data) as unknown as ArrayBuffer);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['БРИГАДИР', 'СМЕНА БОШЛИҚЛАРИ']);
  assert.match(String(wb.worksheets[0].getCell('A2').value), /20:00 дан {2}08:00 гача/);
  assert.equal((await admin.call('GET', '/shift-reports/sheet?date=2026-10-01&shift=night&brigade=9')).status, 400);
  assert.equal((await new Client().call('GET', '/shift-reports/sheet/export?date=2026-10-01&shift=night&brigade=2')).status, 401);
});

test('the chemical technical waste line is renamed once in an existing catalog', async () => {
  const { RawMaterial } = await import('./models/Catalog.js');
  const { renameTechWaste } = await import('./services/catalogSeed.js');
  const { LEGACY_TECH_WASTE_NAME, TECH_WASTE_NAME } = await import('./domain/defaults.js');
  assert.equal(await RawMaterial.countDocuments({ section: 'chemical', name: TECH_WASTE_NAME, active: true }), 1);
  await RawMaterial.updateOne({ section: 'chemical', name: TECH_WASTE_NAME, active: true }, { $set: { name: LEGACY_TECH_WASTE_NAME } });
  await renameTechWaste();
  await renameTechWaste();
  assert.equal(await RawMaterial.countDocuments({ section: 'chemical', name: TECH_WASTE_NAME, active: true }), 1);
  assert.equal(await RawMaterial.countDocuments({ section: 'chemical', name: LEGACY_TECH_WASTE_NAME }), 0);
  // The stone section's own line keeps its name.
  assert.equal(await RawMaterial.countDocuments({ section: 'stone', name: LEGACY_TECH_WASTE_NAME, active: true }), 1);
});

test('director and warehouse manager read every report; only the director edits the schedule', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const catalog = await admin.call<{ raws: { id: string }[]; products: { id: string }[] }>('GET', '/catalog');
  const [rawId, productId] = [catalog.data.raws[0].id, catalog.data.products[0].id];
  for (const [username, role] of [['direktor', 'director'], ['mahmud', 'warehouse']] as const) {
    // A brigade sent along with a viewer role is ignored: viewers belong to no brigade.
    const created = await admin.call<{ role: string; brigade: number | null }>('POST', '/users', { username, fullName: `Ko'ruvchi ${username}`, password: 'secret12', role, brigade: 2 });
    assert.equal(created.status, 201, JSON.stringify(created.error));
    assert.equal(created.data.role, role);
    assert.equal(created.data.brigade, null);
  }
  await admin.call('PUT', '/shift-reports', { date: '2026-09-08', shift: 'day', brigade: 2, raw_use: { [rawId]: 10 }, product_out: { [productId]: 3 } });

  const director = new Client();
  const manager = new Client();
  assert.equal((await director.call('POST', '/auth/login', { username: 'direktor', password: 'secret12' })).status, 200);
  assert.equal((await manager.call('POST', '/auth/login', { username: 'mahmud', password: 'secret12' })).status, 200);

  for (const viewer of [director, manager]) {
    // Everything is readable: shifts of any brigade, lists, reports, the dashboard, the warehouse and the schedule.
    const shift = await viewer.call<{ canEdit: boolean; product_out: Record<string, number> }>('GET', '/shift-reports?date=2026-09-08&shift=day&brigade=2');
    assert.equal(shift.status, 200);
    assert.equal(shift.data.product_out[productId], 3);
    assert.equal(shift.data.canEdit, false);
    assert.equal((await viewer.call('GET', '/shift-reports/sheet?date=2026-09-08&shift=day&brigade=2')).status, 200);
    assert.equal((await viewer.call('GET', '/shift-reports/list?year=2026&month=9')).status, 200);
    assert.equal((await viewer.call('GET', '/reports/2026/9')).status, 200);
    assert.equal((await viewer.call('GET', '/dashboard?year=2026&month=9')).status, 200);
    assert.equal((await viewer.call('GET', '/warehouse?date=2026-09-08')).status, viewer === manager ? 403 : 200, 'the Ombor section is closed to the warehouse manager');
    assert.equal((await viewer.call('GET', '/periods/2026/9')).status, 200);
    assert.equal((await viewer.call('GET', '/schedule?year=2026&month=9')).status, 200);
    // The finished-goods stock and the sales sit on both dashboards; the money-heavy insights stay off the warehouse manager's.
    const dash = await viewer.call<{ sales: unknown; stock: unknown }>('GET', '/dashboard?year=2026&month=9');
    assert.ok(dash.data.sales && dash.data.stock, 'stock and sales cards');
    if (viewer === manager) assert.equal((await viewer.call('GET', '/dashboard/insights?year=2026&month=9')).status, 403);
    // ...and nothing can be written, nor can accounts, catalog or settings be changed.
    assert.equal((await viewer.call('PUT', '/shift-reports', { date: '2026-09-08', shift: 'day', brigade: 2, raw_use: {}, product_out: { [productId]: 9 } })).status, 403);
    // The production director saves the daily intake form (see the stock test); the warehouse manager cannot.
    assert.equal((await viewer.call('PUT', '/warehouse', { date: '2026-09-08', raw_in: {}, product_sale: {} })).status, viewer === manager ? 403 : 200);
    assert.equal((await viewer.call('POST', '/periods/2026/9/lock')).status, 403);
    // The warehouse manager may add a grade missing from the sale form's list (an invalid one is refused); the director may not.
    assert.equal((await viewer.call('POST', '/catalog/products', { density: 0, length: 1200, width: 600, thickness: 50, perPack: 8 })).status, viewer === manager ? 400 : 403);
    assert.equal((await viewer.call('GET', '/users')).status, 403);
  }

  const change = { assignments: [{ date: '2026-09-09', shift: 'day', brigade: 3 }] };
  assert.equal((await director.call('PUT', '/schedule', change)).status, 200, 'the director edits the schedule');
  assert.equal((await manager.call('PUT', '/schedule', change)).status, 403, 'the warehouse manager only views it');
  assert.equal((await manager.call('POST', '/schedule/generate', { year: 2026, month: 9, pattern: '2-2-4', anchorDate: '2026-09-01', order: [1, 2, 3, 4] })).status, 403);
});

test('general director (ceo) reads the statistics only', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  assert.equal((await admin.call('POST', '/users', { username: 'bosh', fullName: 'Bosh direktor', password: 'secret12', role: 'ceo' })).status, 201);
  const ceo = new Client();
  assert.equal((await ceo.call('POST', '/auth/login', { username: 'bosh', password: 'secret12' })).status, 200);

  assert.equal((await ceo.call('GET', '/auth/me')).status, 200);
  for (const path of ['/dashboard?year=2026&month=9', '/settings', '/catalog']) assert.equal((await ceo.call('GET', path)).status, 200, path);
  for (const path of ['/reports/2026/9', '/periods/2026/9', '/shift-reports/list?year=2026&month=9']) {
    assert.equal((await ceo.call('GET', path)).status, 200, path);
  }
  for (const path of ['/warehouse?date=2026-09-08', '/schedule?year=2026&month=9', '/users', '/audit']) {
    assert.equal((await ceo.call('GET', path)).status, 403, path);
  }
  assert.equal((await ceo.call('PUT', '/periods/2026/9/openings', { rawOpening: {}, productOpening: {} })).status, 403);
  assert.equal((await ceo.call('PUT', '/shift-reports', { date: '2026-09-08', shift: 'day', brigade: 1, raw_use: {}, product_out: {} })).status, 403);
  assert.equal((await ceo.call('PUT', '/schedule', { assignments: [{ date: '2026-09-09', shift: 'day', brigade: 3 }] })).status, 403);
  assert.equal((await ceo.call('GET', '/receipts?from=2026-09-01&to=2026-09-30')).status, 403, 'the intake ledger is not statistics');
});

test('raw-material receipts: admin and director enter them, viewers read, stock follows the accepted quantity', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const catalog = await admin.call<{ raws: { id: string; trackStock: boolean }[] }>('GET', '/catalog');
  const raw = catalog.data.raws.find((r) => r.trackStock)!.id;
  for (const [username, role] of [['dir-kirim', 'director'], ['omb-kirim', 'warehouse']] as const) {
    assert.equal((await admin.call('POST', '/users', { username, fullName: username, password: 'secret12', role })).status, 201);
  }
  const director = new Client();
  const manager = new Client();
  assert.equal((await director.call('POST', '/auth/login', { username: 'dir-kirim', password: 'secret12' })).status, 200);
  assert.equal((await manager.call('POST', '/auth/login', { username: 'omb-kirim', password: 'secret12' })).status, 200);

  // A quantity typed by hand in the daily form is kept as its own receipt when ledger receipts take over that day.
  assert.equal((await admin.call('PUT', '/warehouse', { date: '2026-10-05', raw_in: { [raw]: 1000 }, product_sale: {} })).status, 200);
  const receipt = { date: '2026-10-05', item: raw, invoiceQty: 25000, acceptedQty: 24900, supplier: 'MAPRAJ-BIZNES', wagons: null, note: 'Izoh matni' };
  const created = await director.call<{ id: string }>('POST', '/receipts', receipt);
  assert.equal(created.status, 200, JSON.stringify(created.error));
  assert.equal((await admin.call('POST', '/receipts', { ...receipt, date: '2026-10-06', wagons: 2 })).status, 200);

  const list = await admin.call<{ rows: { acceptedQty: number; supplier: string }[]; suppliers: string[] }>('GET', '/receipts?from=2026-10-01&to=2026-10-31');
  assert.equal(list.status, 200);
  assert.equal(list.data.rows.length, 3);
  assert.deepEqual(list.data.rows.map((r) => r.acceptedQty), [1000, 24900, 24900]);
  assert.deepEqual((list.data.rows as unknown as { note: string }[]).map((r) => r.note), ['', 'Izoh matni', 'Izoh matni']);
  assert.equal((await admin.call<{ rows: unknown[] }>('GET', `/receipts?from=2026-10-01&to=2026-10-31&item=${raw}&supplier=MAPRAJ-BIZNES`)).data.rows.length, 2);

  const day = await admin.call<{ raw_in: Record<string, number>; receipted: string[] }>('GET', '/warehouse?date=2026-10-05');
  assert.equal(day.data.raw_in[raw], 25900);
  assert.deepEqual(day.data.receipted, [raw]);
  // The daily form can no longer overwrite an item that has receipts.
  await admin.call('PUT', '/warehouse', { date: '2026-10-05', raw_in: { [raw]: 5 }, product_sale: {} });
  assert.equal((await admin.call<{ raw_in: Record<string, number> }>('GET', '/warehouse?date=2026-10-05')).data.raw_in[raw], 25900);

  // The period's sheet: truck and rail deliveries are separate sections, with totals and signature lines.
  const sheet = await admin.call<{ sections: { name: string; rows: unknown[]; totals: { acceptedQty: number } }[]; grandTotals: { acceptedQty: number } | null; signatures: string[] }>(
    'GET',
    '/receipts/sheet?from=2026-10-01&to=2026-10-31',
  );
  assert.equal(sheet.status, 200);
  assert.equal(sheet.data.sections.length, 2);
  assert.ok(sheet.data.sections[1].name.endsWith('(ТЕМИР ЙУЛ)'));
  assert.deepEqual(sheet.data.sections.map((s) => s.rows.length), [2, 1]);
  assert.equal(sheet.data.grandTotals?.acceptedQty, 50800);
  assert.equal(sheet.data.signatures.length, 2);
  const exported = await admin.call<ArrayBuffer>('GET', '/receipts/export?from=2026-10-01&to=2026-10-31');
  assert.equal(exported.status, 200);
  assert.ok(exported.data.byteLength > 1000);

  // The superadmin and the director write; the warehouse manager only reads (the general director never writes, see above).
  assert.equal((await manager.call('GET', '/receipts?from=2026-10-01&to=2026-10-31')).status, 403, 'the Ombor section is closed to the warehouse manager');
  assert.equal((await manager.call('POST', '/receipts', { ...receipt, date: '2026-10-07' })).status, 403);
  assert.equal((await manager.call('DELETE', `/receipts/${created.data.id}`)).status, 403);
  assert.equal((await manager.call('PUT', '/periods/2026/10/openings', { rawOpening: {}, productOpening: {} })).status, 403);
  const byDirector = await director.call<{ id: string }>('POST', '/receipts', { ...receipt, date: '2026-10-07' });
  assert.equal(byDirector.status, 200, JSON.stringify(byDirector.error));
  assert.equal((await director.call('DELETE', `/receipts/${byDirector.data.id}`)).status, 200);
  assert.equal((await director.call('PUT', '/periods/2026/10/openings', { rawOpening: {}, productOpening: {} })).status, 200);
  assert.equal((await director.call('POST', '/receipts', { ...receipt, supplier: ' ' })).status, 400);
  assert.equal((await director.call('GET', '/receipts?from=2026-10-31&to=2026-10-01')).status, 400);

  // A closed month refuses changes.
  assert.equal((await admin.call('POST', '/periods/2026/10/lock', { locked: true })).status, 200);
  const locked = await director.call('DELETE', `/receipts/${created.data.id}`);
  assert.equal(locked.error?.code, 'LOCKED');
  assert.equal((await admin.call('POST', '/periods/2026/10/lock', { locked: false })).status, 200);

  // Editing and deleting keep the day's intake equal to the sum of its receipts.
  assert.equal((await director.call('PUT', `/receipts/${created.data.id}`, { ...receipt, acceptedQty: 20000 })).status, 200);
  assert.equal((await admin.call<{ raw_in: Record<string, number> }>('GET', '/warehouse?date=2026-10-05')).data.raw_in[raw], 21000);
  assert.equal((await director.call('DELETE', `/receipts/${created.data.id}`)).status, 200);
  assert.equal((await admin.call<{ raw_in: Record<string, number> }>('GET', '/warehouse?date=2026-10-05')).data.raw_in[raw], 1000);
});

test('production director saves the intake form (not the sales), the warehouse manager cannot; finished-goods stock rolls forward day by day', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const catalog = await admin.call<{ raws: { id: string; trackStock: boolean }[] }>('GET', '/catalog');
  const raw = catalog.data.raws.find((r) => r.trackStock)!.id;
  // A grade of its own (density 333), so no earlier test's production leaks into the balances.
  const created = await admin.call<{ id: string }>('POST', '/catalog/products', { density: 333, length: 1200, width: 600, thickness: 50, perPack: 8 });
  assert.ok(created.status === 200 || created.status === 201, JSON.stringify(created.error));
  const product = created.data.id;
  assert.equal((await admin.call('POST', '/users', { username: 'omb-stock', fullName: 'Omborchi', password: 'secret12', role: 'warehouse' })).status, 201);
  const manager = new Client();
  assert.equal((await manager.call('POST', '/auth/login', { username: 'omb-stock', password: 'secret12' })).status, 200);

  // Opening 4 packs; 10 produced on the 3rd, 3 sold on the 4th, 6 produced on the 5th (night shift of brigade 2).
  const opened = await admin.call('PUT', '/periods/2028/05/openings', { rawOpening: {}, productOpening: { [product]: 4 } });
  assert.equal(opened.status, 200, JSON.stringify(opened.error));
  assert.equal((await admin.call('PUT', '/shift-reports', { date: '2028-05-03', shift: 'day', brigade: 1, raw_use: {}, product_out: { [product]: 10 } })).status, 200);
  assert.equal((await admin.call('PUT', '/shift-reports', { date: '2028-05-05', shift: 'night', brigade: 2, raw_use: {}, product_out: { [product]: 6 } })).status, 200);
  // The report's own warehouse sale (7 on the 4th) and the nakladnoy (3 on the 4th) are separate: stock only knows the nakladnoy.
  assert.equal((await admin.call('PUT', '/warehouse', { date: '2028-05-04', raw_in: {}, product_sale: { [product]: 7 } })).status, 200);
  const nakladnoy = await admin.call('POST', '/sales', { date: '2028-05-04', customer: 'STOCK MCHJ', lines: [{ product, packs: 3 }] });
  assert.equal(nakladnoy.status, 200, JSON.stringify(nakladnoy.error));

  type StockRow = { id: string; opening: number; produced: number; sold: number; balance: number; m3: number; tons: number };
  const stockOf = async (date: string): Promise<StockRow> => {
    const sheet = await manager.call<{ rows: StockRow[] }>('GET', `/warehouse/stock?date=${date}`);
    assert.equal(sheet.status, 200, JSON.stringify(sheet.error));
    return sheet.data.rows.find((r) => r.id === product)!;
  };
  const figures = (row: StockRow) => [row.opening, row.produced, row.sold, row.balance];
  assert.deepEqual(figures(await stockOf('2028-05-02')), [4, 0, 0, 4]);
  assert.deepEqual(figures(await stockOf('2028-05-03')), [4, 10, 0, 14]);
  assert.deepEqual(figures(await stockOf('2028-05-04')), [14, 0, 3, 11]);
  const fifth = await stockOf('2028-05-05');
  assert.deepEqual(figures(fifth), [11, 6, 0, 17]);
  assert.ok(Math.abs(fifth.m3 - (17 * 8 * 1200 * 600 * 50) / 1e9) < 1e-9);
  assert.ok(Math.abs(fifth.tons - (fifth.m3 * 333) / 1000) < 1e-9);
  // The balance carries into the next month without any opening being typed.
  assert.deepEqual(figures(await stockOf('2028-06-02')), [17, 0, 0, 17]);
  assert.equal((await manager.call('GET', '/warehouse/stock?date=2028-13-40')).status, 400);

  // The sales department reads the stock and nothing else yet.
  assert.equal((await admin.call('POST', '/users', { username: 'sotuv-stock', fullName: 'Sotuvchi', password: 'secret12', role: 'sales' })).status, 201);
  const sales = new Client();
  assert.equal((await sales.call('POST', '/auth/login', { username: 'sotuv-stock', password: 'secret12' })).status, 200);
  const salesSheet = await sales.call<{ rows: StockRow[] }>('GET', '/warehouse/stock?date=2028-05-05');
  assert.equal(salesSheet.status, 200, JSON.stringify(salesSheet.error));
  assert.deepEqual(figures(salesSheet.data.rows.find((r) => r.id === product)!), [11, 6, 0, 17]);
  assert.equal((await sales.call('GET', '/warehouse?date=2028-05-05')).status, 403);
  assert.equal((await sales.call('PUT', '/warehouse', { date: '2028-05-05', raw_in: {}, product_sale: { [product]: 1 } })).status, 403);
  assert.equal((await sales.call('GET', '/receipts?from=2028-05-01&to=2028-05-31')).status, 403);

  // The warehouse manager cannot write the intake form at all.
  assert.equal((await manager.call('PUT', '/warehouse', { date: '2028-05-04', raw_in: { [raw]: 7 }, product_sale: {} })).status, 403);

  // The production director's save writes the intake and leaves the sales of the day untouched.
  assert.equal((await admin.call('POST', '/users', { username: 'dir-stock', fullName: 'Direktor', password: 'secret12', role: 'director' })).status, 201);
  const director = new Client();
  assert.equal((await director.call('POST', '/auth/login', { username: 'dir-stock', password: 'secret12' })).status, 200);
  const saved = await director.call('PUT', '/warehouse', { date: '2028-05-04', raw_in: { [raw]: 7 }, product_sale: { [product]: 50 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.error));
  const day = await admin.call<{ raw_in: Record<string, number>; product_sale: Record<string, number> }>('GET', '/warehouse?date=2028-05-04');
  assert.equal(day.data.raw_in[raw], 7);
  assert.equal(day.data.product_sale[product], 7);

  // A closed month refuses the director too.
  assert.equal((await admin.call('POST', '/periods/2028/05/lock', { locked: true })).status, 200);
  const closed = await director.call('PUT', '/warehouse', { date: '2028-05-04', raw_in: { [raw]: 8 }, product_sale: {} });
  assert.equal(closed.error?.code, 'LOCKED');
  assert.equal((await admin.call('POST', '/periods/2028/05/lock', { locked: false })).status, 200);
});

test('sales: nakladnoys take packs out of the stock, number per month, cancel puts them back, Excel on one sheet', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const created = await admin.call<{ id: string }>('POST', '/catalog/products', { density: 444, length: 1200, width: 600, thickness: 50, perPack: 8 });
  assert.ok(created.status === 200 || created.status === 201, JSON.stringify(created.error));
  const product = created.data.id;
  assert.equal((await admin.call('POST', '/users', { username: 'omb-sotuv', fullName: 'Omborchi Sotuv', password: 'secret12', role: 'warehouse' })).status, 201);
  assert.equal((await admin.call('POST', '/users', { username: 'sotuv-1', fullName: 'Sotuvchi', password: 'secret12', role: 'sales' })).status, 201);
  assert.equal((await admin.call('POST', '/users', { username: 'dir-sotuv', fullName: 'Direktor', password: 'secret12', role: 'director' })).status, 201);
  const login = async (username: string): Promise<Client> => {
    const client = new Client();
    assert.equal((await client.call('POST', '/auth/login', { username, password: 'secret12' })).status, 200);
    return client;
  };
  const [keeper, sales, director] = [await login('omb-sotuv'), await login('sotuv-1'), await login('dir-sotuv')];

  // 20 packs in stock on the 1st of July, 10 more produced on the 3rd, 2 sold on the 4th in the report's own daily form.
  assert.equal((await admin.call('PUT', '/periods/2028/07/openings', { rawOpening: {}, productOpening: { [product]: 20 } })).status, 200);
  assert.equal((await admin.call('PUT', '/shift-reports', { date: '2028-07-03', shift: 'day', brigade: 1, raw_use: {}, product_out: { [product]: 10 } })).status, 200);
  assert.equal((await admin.call('PUT', '/warehouse', { date: '2028-07-04', raw_in: {}, product_sale: { [product]: 2 } })).status, 200);

  type Row = { id: string; opening: number; produced: number; sold: number; balance: number };
  const stockOf = async (date: string): Promise<number[]> => {
    const sheet = await keeper.call<{ rows: Row[] }>('GET', `/warehouse/stock?date=${date}`);
    const row = sheet.data.rows.find((r) => r.id === product)!;
    return [row.opening, row.produced, row.sold, row.balance];
  };
  const body = (date: string, packs: number, extra: Record<string, unknown> = {}) => ({
    date,
    customer: 'FAROVON INVEST TERMIZ MCHJ',
    customerAddress: 'TERMIZ',
    transport: 'HOWO',
    vehicle: '01615LNA',
    driver: 'TANGIROV XAYRULLA',
    driverPhone: '+998 99 038 00 32',
    guard: "TO'RANAZAROV MUZAFFAR",
    receiver: 'TURAYEV ERKIN',
    lines: [{ product, packs, price: 1_000_000 }],
    ...extra,
  });
  type SaleOut = { id: string; number: string; status: string; handedBy: string; totals: { packs: number; m3: number; tons: number; amount: number | null } };

  // The monthly report knows only its own warehouse sales; nakladnoys must never move it.
  type ReportRow = { item: { id: string }; sales: number; closing: number };
  const reportRow = async (): Promise<ReportRow> => {
    const report = await admin.call<{ productSections: { rows: ReportRow[] }[] }>('GET', '/reports/2028/7');
    return report.data.productSections.flatMap((s) => s.rows).find((r) => r.item.id === product)!;
  };
  const reportBefore = await reportRow();
  assert.deepEqual([reportBefore.sales, reportBefore.closing], [2, 28]);

  // The sales department records the sale: numbered 1/07; the report's own 2 packs are not stock sales.
  const first = await sales.call<SaleOut>('POST', '/sales', body('2028-07-04', 5));
  assert.equal(first.status, 200, JSON.stringify(first.error));
  assert.equal(first.data.number, '1/07');
  assert.equal(first.data.handedBy, 'Шерзод', 'the warehouse keeper of the settings signs when none is typed');
  const m3 = (5 * 8 * 1200 * 600 * 50) / 1e9;
  assert.ok(Math.abs(first.data.totals.m3 - m3) < 1e-9);
  assert.ok(Math.abs(first.data.totals.tons - (m3 * 444) / 1000) < 1e-9);
  assert.equal(first.data.totals.amount, Math.round(m3 * 1_000_000));
  assert.deepEqual(await stockOf('2028-07-04'), [30, 0, 5, 25]);

  // More than the stock holds is refused. The daily form still saves the report's own sale and does not touch the stock.
  const tooMany = await sales.call('POST', '/sales', body('2028-07-04', 100));
  assert.equal(tooMany.error?.code, 'CONFLICT');
  assert.equal((await admin.call('PUT', '/warehouse', { date: '2028-07-04', raw_in: {}, product_sale: { [product]: 1 } })).status, 200);
  assert.deepEqual(await stockOf('2028-07-04'), [30, 0, 5, 25]);
  const day = await admin.call<{ product_sale: Record<string, number> }>('GET', '/warehouse?date=2028-07-04');
  assert.equal(day.data.product_sale[product], 1, 'the daily form keeps its own figure');

  // The warehouse manager edits it: the old 5 packs count as available again, but only produced goods can be sold.
  const edited = await keeper.call<SaleOut>('PUT', `/sales/${first.data.id}`, body('2028-07-04', 30));
  assert.equal(edited.status, 200, JSON.stringify(edited.error));
  assert.deepEqual(await stockOf('2028-07-04'), [30, 0, 30, 0]);
  assert.equal((await keeper.call('PUT', `/sales/${first.data.id}`, body('2028-07-04', 31))).error?.code, 'CONFLICT');
  assert.equal((await keeper.call('PUT', `/sales/${first.data.id}`, body('2028-08-04', 3))).status, 400, 'a sale does not move to another month');
  assert.equal((await keeper.call('PUT', `/sales/${first.data.id}`, body('2028-07-04', 5))).status, 200);

  const second = await keeper.call<SaleOut>('POST', '/sales', body('2028-07-05', 3, { customer: 'BOSHQA MCHJ', handedBy: 'Omborchi Aka' }));
  assert.equal(second.data.number, '2/07');
  assert.equal(second.data.handedBy, 'Omborchi Aka');
  assert.deepEqual(await stockOf('2028-07-05'), [25, 0, 3, 22]);

  // Cancelling returns the packs; a cancelled sale is read-only and keeps its number.
  const cancelled = await keeper.call<SaleOut>('POST', `/sales/${first.data.id}/cancel`, {});
  assert.equal(cancelled.data.status, 'cancelled');
  assert.deepEqual(await stockOf('2028-07-04'), [30, 0, 0, 30]);
  const reportAfter = await reportRow();
  assert.deepEqual([reportAfter.sales, reportAfter.closing], [1, 29], 'only the daily form (2 → 1) moved the report, no nakladnoy did');
  assert.equal((await keeper.call('POST', `/sales/${first.data.id}/cancel`, {})).error?.code, 'CONFLICT');
  assert.equal((await keeper.call('PUT', `/sales/${first.data.id}`, body('2028-07-04', 1))).error?.code, 'CONFLICT');

  // Only the admin deletes a nakladnoy for good; the last number is then issued again.
  assert.equal((await keeper.call('DELETE', `/sales/${second.data.id}`)).status, 403);
  assert.equal((await sales.call('DELETE', `/sales/${second.data.id}`)).status, 403);
  assert.equal((await admin.call('DELETE', `/sales/${second.data.id}`)).status, 200);
  assert.equal((await admin.call('GET', `/sales/${second.data.id}`)).status, 404);
  assert.deepEqual(await stockOf('2028-07-05'), [30, 0, 0, 30], 'the deleted sale hands its packs back');
  const reissued = await keeper.call<SaleOut>('POST', '/sales', body('2028-07-05', 3, { customer: 'BOSHQA MCHJ', handedBy: 'Omborchi Aka' }));
  assert.equal(reissued.data.number, '2/07');

  // What the warehouse manager reads: the month with who bought how much, and the values to pick next time.
  const list = await keeper.call<{
    sales: SaleOut[];
    totals: { sales: number; packs: number };
    byCustomer: { name: string; sales: number; packs: number }[];
    byProduct: { name: string; packs: number }[];
  }>('GET', '/sales?year=2028&month=7');
  assert.equal(list.status, 200);
  assert.equal(list.data.sales.length, 2, 'the cancelled one and the second one');
  assert.equal(list.data.totals.sales, 1);
  assert.equal(list.data.totals.packs, 3);
  assert.deepEqual(list.data.byCustomer.map((c) => [c.name, c.packs]), [['BOSHQA MCHJ', 3]]);

  // The dashboard shows the month's nakladnoy sales and the stock; July 2028 is ahead, so the stock is that of its first day.
  const dash = await admin.call<{
    sales: { sales: number; packs: number; byCustomer: { name: string; packs: number }[]; byProduct: { packs: number }[] };
    stock: { date: string; totals: { packs: number }; rows: { id: string; packs: number }[] };
  }>('GET', '/dashboard?year=2028&month=7');
  assert.equal(dash.status, 200, JSON.stringify(dash.error));
  assert.deepEqual([dash.data.sales.sales, dash.data.sales.packs, dash.data.sales.byProduct[0].packs], [1, 3, 3], 'the cancelled one is not counted');
  assert.deepEqual(dash.data.sales.byCustomer.map((c) => [c.name, c.packs]), [['BOSHQA MCHJ', 3]]);

  // The extra statistics: same audience as the dashboard's warehouse part; money-carrying, so the keeper and the sales desk do not get them.
  type Insights = {
    production: { comparison: { current: { year: number; month: number; tons: number } }; brigades: { number: number; tons: number }[]; sorts: { section: string }[] };
    operations: { sales: { trend: { year: number; month: number; sales: number; cancelled: number }[] }; unsold: { name: string; packs: number }[]; attendance: unknown[] };
  };
  const insights = await admin.call<Insights>('GET', '/dashboard/insights?year=2028&month=7');
  assert.equal(insights.status, 200, JSON.stringify(insights.error));
  assert.deepEqual([insights.data.production.comparison.current.year, insights.data.production.comparison.current.month], [2028, 7]);
  assert.equal(insights.data.production.brigades.length, 4);
  assert.deepEqual(insights.data.production.sorts.map((s) => s.section), ['main', 'nk', 'sort2', 'sort3']);
  assert.deepEqual(insights.data.operations.sales.trend.at(-1), { ...insights.data.operations.sales.trend.at(-1)!, year: 2028, month: 7, sales: 1, cancelled: 1 });
  assert.equal(insights.data.operations.sales.trend.length, 6);
  assert.equal(insights.data.operations.attendance.length, 4);
  assert.equal((await director.call('GET', '/dashboard/insights?year=2028&month=7')).status, 200);
  assert.equal((await keeper.call('GET', '/dashboard/insights?year=2028&month=7')).status, 403);
  assert.equal((await sales.call('GET', '/dashboard/insights?year=2028&month=7')).status, 403);
  assert.equal(dash.data.stock.date, '2028-07-01');
  assert.equal(dash.data.stock.rows.find((r) => r.id === product)?.packs, 20);
  // The superadmin, the production director, the general director and the warehouse manager (who answers for stock and sales) see them.
  assert.equal((await admin.call('POST', '/users', { username: 'bosh-dir', fullName: 'Bosh direktor', password: 'secret12', role: 'ceo' })).status, 201);
  const ceo = await login('bosh-dir');
  type Warehouse = { sales: unknown; stock: unknown };
  const seen = async (client: Client): Promise<boolean[]> => {
    const response = await client.call<Warehouse>('GET', '/dashboard?year=2028&month=7');
    assert.equal(response.status, 200, JSON.stringify(response.error));
    return [response.data.sales !== null, response.data.stock !== null];
  };
  assert.deepEqual([await seen(director), await seen(ceo)], [[true, true], [true, true]]);
  assert.deepEqual(await seen(keeper), [true, true]);
  const { stockDateOf } = await import('./services/stock.js');
  assert.deepEqual([stockDateOf(2026, 12, '2026-12-09'), stockDateOf(2026, 11, '2026-12-09'), stockDateOf(2027, 1, '2026-12-09'), stockDateOf(2028, 2, '2030-01-01')], ['2026-12-09', '2026-11-30', '2027-01-01', '2028-02-29']);
  const meta = await sales.call<{ seller: { name: string; address: string }; lookups: Record<string, { value: string; extra: string }[]>; products: { id: string }[] }>('GET', '/sales/meta');
  assert.ok(meta.data.products.some((p) => p.id === product));
  assert.ok(meta.data.seller.name.length > 0 && meta.data.seller.address.length > 0, 'the nakladnoy print needs the seller');
  assert.deepEqual(meta.data.lookups.customer.find((c) => c.value === 'FAROVON INVEST TERMIZ MCHJ'), { value: 'FAROVON INVEST TERMIZ MCHJ', extra: 'TERMIZ' });
  assert.deepEqual(meta.data.lookups.driver.find((c) => c.value === 'TANGIROV XAYRULLA')?.extra, '+998 99 038 00 32');

  // The nakladnoy comes as an Excel file with both copies on one page.
  const exported = await keeper.call<ArrayBuffer>('GET', `/sales/${reissued.data.id}/export`);
  assert.equal(exported.status, 200);
  const bytes = new Uint8Array(exported.data);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK', 'an xlsx is a zip');
  const sheetText = JSON.stringify(await workbookValues(exported.data));
  assert.ok(sheetText.includes('BASALTIUM'), 'product names start with the brand on the nakladnoy');
  assert.ok(!sheetText.includes('BASALTIUM BASALTIUM'), 'the brand is written once');

  // The same nakladnoy as a PDF with Cyrillic text (an embedded font), and Telegram needs a linked chat.
  const pdf = await keeper.call<ArrayBuffer>('GET', `/sales/${reissued.data.id}/pdf`);
  assert.equal(pdf.status, 200);
  const pdfBytes = Buffer.from(pdf.data);
  assert.equal(pdfBytes.subarray(0, 5).toString('latin1'), '%PDF-', 'a PDF starts with its signature');
  assert.ok(pdfBytes.length > 20_000, 'the font is embedded');
  assert.equal((await director.call('GET', `/sales/${reissued.data.id}/pdf`)).status, 200, 'the director may read it too');
  assert.equal((await keeper.call('POST', `/sales/${reissued.data.id}/telegram`)).status, 400, 'no bot configured in this test');

  // The seller is written on a nakladnoy once and the next ones keep it; a sale made before that shows the plant's block.
  type SellerOut = { id: string; sellerName: string; sellerAddress: string };
  assert.equal((await sales.call<SellerOut>('GET', `/sales/${reissued.data.id}`)).data.sellerName, meta.data.seller.name);
  const withSeller = await sales.call<SellerOut>('POST', '/sales', body('2028-07-06', 1, { sellerName: 'TEST SOTUVCHI MCHJ', sellerAddress: 'TEST MANZIL 1' }));
  assert.equal(withSeller.status, 200, JSON.stringify(withSeller.error));
  assert.deepEqual([withSeller.data.sellerName, withSeller.data.sellerAddress], ['TEST SOTUVCHI MCHJ', 'TEST MANZIL 1']);
  const metaAfter = await sales.call<{ seller: { name: string; address: string }; lookups: Record<string, { value: string; extra: string }[]> }>('GET', '/sales/meta');
  assert.deepEqual(metaAfter.data.seller, { name: 'TEST SOTUVCHI MCHJ', address: 'TEST MANZIL 1' });
  assert.deepEqual(metaAfter.data.lookups.seller.find((s) => s.value === 'TEST SOTUVCHI MCHJ'), { value: 'TEST SOTUVCHI MCHJ', extra: 'TEST MANZIL 1' });
  const kept = await sales.call<SellerOut>('POST', '/sales', body('2028-07-06', 1));
  assert.equal(kept.status, 200, JSON.stringify(kept.error));
  assert.deepEqual([kept.data.sellerName, kept.data.sellerAddress], ['TEST SOTUVCHI MCHJ', 'TEST MANZIL 1'], 'a nakladnoy without a seller keeps the last one');
  const keptSheet = JSON.stringify(await workbookValues((await keeper.call<ArrayBuffer>('GET', `/sales/${kept.data.id}/export`)).data));
  assert.ok(keptSheet.includes('TEST SOTUVCHI MCHJ') && keptSheet.includes('TEST MANZIL 1'), 'the Excel file names the written seller');

  // Roles: the director only reads; the general director and brigadiers see nothing; the closed month refuses.
  assert.equal((await director.call('GET', '/sales?year=2028&month=7')).status, 200);
  assert.equal((await director.call('POST', '/sales', body('2028-07-06', 1))).status, 403);
  assert.equal((await sales.call('GET', '/receipts?from=2028-07-01&to=2028-07-31')).status, 403);
  assert.equal((await admin.call('POST', '/periods/2028/07/lock', { locked: true })).status, 200);
  assert.equal((await sales.call('POST', '/sales', body('2028-07-06', 1))).error?.code, 'LOCKED');
  assert.equal((await admin.call('POST', '/periods/2028/07/lock', { locked: false })).status, 200);

  // A grade missing from the form's list can be added by the sales side itself.
  const added = await sales.call<{ id: string }>('POST', '/catalog/products', { density: 555, length: 1200, width: 600, thickness: 70, perPack: 6 });
  assert.ok(added.status === 200 || added.status === 201, JSON.stringify(added.error));
  assert.equal((await sales.call('PUT', '/catalog/products/reorder', { ids: [] })).status, 403);
});

test('attendance sheet: only the own brigadier and the admin write, the viewers read', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  assert.equal((await admin.call('POST', '/users', { username: 'kadr', fullName: 'Kadrlar boshligi', password: 'secret12', role: 'hr' })).status, 201);
  assert.equal((await admin.call('POST', '/users', { username: 'tabeldir', fullName: 'Direktor', password: 'secret12', role: 'director' })).status, 201);
  const login = async (username: string): Promise<Client> => {
    const client = new Client();
    assert.equal((await client.call('POST', '/auth/login', { username, password: 'secret12' })).status, 200);
    return client;
  };
  for (const brigade of [1, 2]) {
    assert.equal((await admin.call('POST', '/users', { username: `tabel${brigade}`, fullName: `Tabel ${brigade}`, password: 'secret12', role: 'brigadier', brigade })).status, 201);
  }
  const [brig1, brig2, hr, director] = [await login('tabel1'), await login('tabel2'), await login('kadr'), await login('tabeldir')];

  const created = await brig1.call<{ id: string }>('POST', '/attendance/workers', { brigade: 1, fullName: 'Test Ishchi', position: 'Operator' });
  assert.equal(created.status, 201);
  assert.equal((await brig1.call('POST', '/attendance/workers', { brigade: 1, fullName: 'Qolda Kiritilgan', position: '  Yangi   lavozim X ' })).status, 201);
  const positions = await brig2.call<string[]>('GET', '/attendance/positions');
  assert.ok(positions.data.includes('Бригадир'), 'the plant positions are always offered');
  assert.ok(positions.data.includes('Yangi lavozim X'), 'a hand-typed position joins the picker of every brigade');
  assert.equal(positions.data.filter((p) => p === 'Yangi lavozim X').length, 1);
  assert.equal((await brig2.call('POST', '/attendance/workers', { brigade: 1, fullName: 'Begona', position: '' })).status, 403, 'another brigade cannot add');
  assert.equal((await hr.call('POST', '/attendance/workers', { brigade: 1, fullName: 'Begona', position: '' })).status, 403);

  const worker = created.data.id;
  const mark = (status: string | null, date = '2026-09-02', hours: number | null = null) => ({ brigade: 1, marks: [{ worker, date, status, hours }] });
  assert.equal((await brig1.call('PUT', '/attendance/marks', mark('day'))).status, 200);
  assert.equal((await brig1.call('PUT', '/attendance/marks', mark('night', '2026-09-03', 8))).status, 200);
  assert.equal((await brig1.call('PUT', '/attendance/marks', mark('leave', '2026-09-04', 12))).status, 200);
  assert.equal((await brig1.call('PUT', '/attendance/marks', mark('day', '2099-01-01'))).status, 400, 'the future cannot be marked');
  for (const client of [brig2, hr, director]) assert.equal((await client.call('PUT', '/attendance/marks', mark('absent'))).status, 403);
  assert.equal((await admin.call('PUT', '/attendance/marks', mark('absent', '2026-09-05'))).status, 200, 'the admin writes every brigade');

  type Sheet = { canEdit: boolean; workers: { id: string; marks: Record<string, { status: string; hours: number }> }[] };
  for (const [client, canEdit] of [[director, false], [hr, false], [brig1, true], [admin, true]] as const) {
    const sheet = await client.call<Sheet>('GET', '/attendance?year=2026&month=9&brigade=1');
    assert.equal(sheet.status, 200);
    assert.equal(sheet.data.canEdit, canEdit);
    const marks = sheet.data.workers.find((w) => w.id === worker)?.marks;
    assert.deepEqual(marks?.[2], { status: 'day', hours: 12 }, 'a shift defaults to 12 hours');
    assert.deepEqual(marks?.[3], { status: 'night', hours: 8 });
    assert.deepEqual(marks?.[4], { status: 'leave', hours: 0 }, 'leave carries no hours');
    assert.deepEqual(marks?.[5], { status: 'absent', hours: 0 });
  }
  assert.equal((await brig2.call('GET', '/attendance?year=2026&month=9&brigade=1')).status, 403, 'a brigadier reads only the own brigade');
  assert.equal((await hr.call('GET', '/receipts?from=2026-09-01&to=2026-09-30')).status, 403, 'the HR head reaches the attendance sheet only');

  type Printable = { title: string; rows: { cells: string[]; days: number; hours: number; nightDays: number; absent: number; leave: number }[]; signatures: string[] };
  for (const client of [director, hr, brig1, admin]) {
    const printable = await client.call<Printable>('GET', '/attendance/sheet?year=2026&month=9&brigade=1');
    assert.equal(printable.status, 200);
    const row = printable.data.rows.find((r) => r.cells[1] === 'К');
    assert.deepEqual([row?.cells[2], row?.cells[3], row?.cells[4]], ['Т8', 'Ж', 'Й'], 'hours other than 12 are written beside the letter');
    assert.deepEqual([row?.days, row?.hours, row?.nightDays, row?.absent, row?.leave], [2, 20, 1, 1, 1]);
    assert.ok(printable.data.signatures.length >= 2);
  }
  assert.equal((await brig2.call('GET', '/attendance/sheet?year=2026&month=9&brigade=1')).status, 403);

  // The dashboard compares brigades per person-hour from the tabel: brigade 1 worked 12 + 8 = 20 h in September.
  const dashboard = await admin.call<{ brigades: { number: number; workedHours: number; kgPerHour: number | null }[] }>('GET', '/dashboard?year=2026&month=9');
  assert.equal(dashboard.status, 200);
  const [first, second] = [1, 2].map((n) => dashboard.data.brigades.find((b) => b.number === n));
  assert.equal(first?.workedHours, 20);
  assert.equal(second?.workedHours, 0);
  assert.equal(second?.kgPerHour, null, 'no hours in the tabel, no productivity figure');

  assert.equal((await brig1.call('PUT', '/attendance/marks', mark(null))).status, 200);
  const cleared = await brig1.call<Sheet>('GET', '/attendance?year=2026&month=9&brigade=1');
  assert.equal(cleared.data.workers.find((w) => w.id === worker)?.marks[2], undefined);
});

test('pay sheet: wages and the fund are seen by the admin and the directors, typed in by the admin and the production director', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const roles: [string, string, number?][] = [['paydirector', 'director'], ['payceo', 'ceo'], ['payhr', 'hr'], ['paybrig', 'brigadier', 4]];
  for (const [username, role, brigade] of roles) {
    assert.equal((await admin.call('POST', '/users', { username, fullName: username, password: 'secret12', role, ...(brigade ? { brigade } : {}) })).status, 201);
  }
  const login = async (username: string): Promise<Client> => {
    const client = new Client();
    assert.equal((await client.call('POST', '/auth/login', { username, password: 'secret12' })).status, 200);
    return client;
  };
  const [director, ceo, hr, brigadier] = [await login('paydirector'), await login('payceo'), await login('payhr'), await login('paybrig')];

  const created = await admin.call<{ id: string }>('POST', '/attendance/workers', { brigade: 4, fullName: 'Maosh Ishchi', position: 'Оператор' });
  assert.equal(created.status, 201);
  const worker = created.data.id;
  const marks = [
    { worker, date: '2026-10-02', status: 'day', hours: null },
    { worker, date: '2026-10-03', status: 'night', hours: null },
    { worker, date: '2026-10-04', status: 'absent', hours: null },
  ];
  assert.equal((await admin.call('PUT', '/attendance/marks', { brigade: 4, marks })).status, 200);

  const pay = { brigade: 4, year: 2026, month: 10, rows: [{ worker, hourlyRate: 20000, overtimeHours: 2, nightOvertimeHours: 1 }] };
  assert.equal((await director.call('PUT', '/attendance/pay', pay)).status, 200, 'the production director types the rates in');
  for (const client of [ceo, hr, brigadier]) assert.equal((await client.call('PUT', '/attendance/pay', pay)).status, 403);
  const strange = { ...pay, rows: [{ worker: 'a'.repeat(24), hourlyRate: 1 }] };
  assert.equal((await admin.call('PUT', '/attendance/pay', strange)).status, 400, 'a worker that is not in the brigade is refused');

  type Pay = { baseHours: number; nightHours: number; basePay: number; nightPay: number; overtimePay: number; total: number; fund: number; rate: number };
  type Sheet = { canEditPay?: boolean; paySummary?: { fund: number; total: number; extra: number; fromFund: number }; workers: { id: string; pay?: Pay }[] };
  const read = async (client: Client): Promise<Sheet> => (await client.call<Sheet>('GET', '/attendance?year=2026&month=10&brigade=4')).data;

  // 24 h worked, 8 of them at night: 24 x 20000 + 8 x 20000 / 2 + (2 + 1.5) x 20000.
  const expected = { rate: 20000, baseHours: 24, nightHours: 8, basePay: 480000, nightPay: 80000, overtimePay: 70000, total: 630000, fund: 3600000 };
  for (const [client, editable] of [[admin, true], [director, true], [ceo, false]] as const) {
    const sheet = await read(client);
    assert.deepEqual({ ...sheet.workers.find((w) => w.id === worker)?.pay }, { ...expected, overtimeHours: 2, nightOvertimeHours: 1 });
    assert.deepEqual(sheet.paySummary, { fund: 3600000, total: 630000, extra: 150000, fromFund: 480000 });
    assert.equal(sheet.canEditPay, editable);
  }
  for (const client of [hr, brigadier]) {
    const sheet = await read(client);
    assert.equal(sheet.paySummary, undefined, 'wages never reach the brigadier or the HR head');
    assert.equal(sheet.canEditPay, undefined);
    assert.equal('pay' in (sheet.workers[0] ?? {}), false);
  }

  type Printable = { pay: { title: string; approval: string[]; summary: { total: number } } | null; rows: { pay: Pay | null }[] };
  const printed = await director.call<Printable>('GET', '/attendance/sheet?year=2026&month=10&brigade=4');
  assert.equal(printed.data.pay?.summary.total, 630000);
  assert.equal(printed.data.pay?.title, '4-бригада ишчи ходимларига Октябр ойи учун иш ҳақи тўлаш');
  assert.match(printed.data.pay?.approval.at(-1) ?? '', /2026 й\./);
  assert.equal((await brigadier.call<Printable>('GET', '/attendance/sheet?year=2026&month=10&brigade=4')).data.pay, null);

  type Dashboard = { payroll: { fund: number; total: number; extra: number; fromFund: number; brigades: { number: number; total: number }[] } | null };
  for (const client of [admin, director, ceo]) {
    const dashboard = await client.call<Dashboard>('GET', '/dashboard?year=2026&month=10');
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.data.payroll?.total, 630000);
    assert.equal(dashboard.data.payroll?.brigades.find((b) => b.number === 4)?.total, 630000);
  }
  assert.equal((await brigadier.call<Dashboard>('GET', '/dashboard?year=2026&month=10')).data.payroll, null);
});

test('telegram: link, sign in with it, shift reminder to the brigadier, brigadier message to a worker', async () => {
  process.env.TELEGRAM_BOT_TOKEN = '123456:test-token';
  process.env.TELEGRAM_BOT_USERNAME = 'basalt_test_bot';
  process.env.CRON_SECRET = 'cron-secret-for-tests';
  const { config } = await import('./config.js');
  const { createHash } = await import('node:crypto');
  const { ShiftAssignment } = await import('./models/Period.js');
  const { lastEndedShift } = await import('./services/telegram.js');
  const webhookSecret = createHash('sha256').update(`telegram-webhook:${config.jwtSecret}`).digest('hex');

  const sent: { method: string; body: Record<string, unknown> }[] = [];
  /** Canned answers of the fake Telegram API by method name; everything else answers `ok`. */
  const replies: Record<string, object> = {};
  /** What the fake Expo push service was asked to deliver. */
  const pushed: { to: string; title: string; body: string }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('https://exp.host/')) {
      const messages = JSON.parse(String(init?.body ?? '[]')) as { to: string; title: string; body: string }[];
      pushed.push(...messages);
      return Promise.resolve(new Response(JSON.stringify({ data: messages.map(() => ({ status: 'ok' })) }), { headers: { 'content-type': 'application/json' } }));
    }
    if (!url.startsWith('https://api.telegram.org/')) return realFetch(input, init);
    const body = init?.body instanceof FormData ? Object.fromEntries(init.body.entries()) : (JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
    sent.push({ method: url.split('/').pop() ?? '', body });
    const reply = replies[url.split('/').pop() ?? ''] ?? { ok: true, result: {} };
    return Promise.resolve(new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } }));
  }) as typeof fetch;
  const webhook = (update: object, secret = webhookSecret) =>
    fetch(`${base}/telegram/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify(update) });
  const textTo = (chat: string): string[] => sent.filter((s) => s.method === 'sendMessage' && s.body.chat_id === chat).map((s) => String(s.body.text));
  const tokenOf = (url: string): string => url.split('start=')[1].slice(2);

  try {
    const admin = new Client();
    assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
    assert.equal((await admin.call('POST', '/users', { username: 'tg3', fullName: 'Telegram Brigadir', password: 'secret12', role: 'brigadier', brigade: 3 })).status, 201);
    assert.equal((await admin.call('POST', '/users', { username: 'tg4', fullName: 'Boshqa Brigadir', password: 'secret12', role: 'brigadier', brigade: 4 })).status, 201);
    const brig = new Client();
    assert.equal((await brig.call('POST', '/auth/login', { username: 'tg3', password: 'secret12' })).status, 200);
    const other = new Client();
    assert.equal((await other.call('POST', '/auth/login', { username: 'tg4', password: 'secret12' })).status, 200);

    // the webhook only answers to Telegram's secret
    assert.equal((await webhook({}, 'wrong')).status, 403);

    // link the brigadier's own chat from the profile
    assert.equal((await brig.call<{ enabled: boolean; linked: boolean }>('GET', '/telegram/status')).data.linked, false);
    const link = await brig.call<{ url: string }>('POST', '/telegram/link');
    assert.match(link.data.url, /^https:\/\/t\.me\/basalt_test_bot\?start=u_/);
    assert.equal((await webhook({ message: { chat: { id: 111, type: 'private' }, text: `/start u_${tokenOf(link.data.url)}` } })).status, 200);
    assert.equal((await brig.call<{ linked: boolean }>('GET', '/telegram/status')).data.linked, true);
    assert.ok(textTo('111').some((t) => t.includes('ulandi')));
    // a code works once
    await webhook({ message: { chat: { id: 222, type: 'private' }, text: `/start u_${tokenOf(link.data.url)}` } });
    assert.ok(textTo('222').some((t) => t.includes('eskirgan')));

    // a brigadier invites a worker of the own brigade; another brigade's brigadier cannot
    const worker = await brig.call<{ id: string }>('POST', '/attendance/workers', { brigade: 3, fullName: 'Telegram Ishchi', position: 'Оператор' });
    assert.equal(worker.status, 201);
    assert.equal((await other.call('POST', `/telegram/workers/${worker.data.id}/link`)).status, 403);
    const invite = await brig.call<{ url: string }>('POST', `/telegram/workers/${worker.data.id}/link`);
    assert.match(invite.data.url, /start=w_/);
    await webhook({ message: { chat: { id: 333, type: 'private' }, text: `/start w_${tokenOf(invite.data.url)}` } });
    const sheet = await brig.call<{ workers: { id: string; telegram: boolean }[] }>('GET', '/attendance?year=2026&month=9&brigade=3');
    assert.equal(sheet.data.workers.find((w) => w.id === worker.data.id)?.telegram, true);
    assert.ok(!JSON.stringify(sheet.data).includes('333'), 'the chat id never reaches the browser');

    // brigadier -> own workers only
    const notified = await brig.call<{ linked: number; sent: number }>('POST', '/telegram/notify', { brigade: 3, text: 'Ertaga 08:00 da smena' });
    assert.deepEqual([notified.data.linked, notified.data.sent], [1, 1]);
    assert.ok(textTo('333').some((t) => t.includes('Ertaga 08:00 da smena') && t.includes('3-brigada')));
    assert.equal((await other.call('POST', '/telegram/notify', { brigade: 3, text: 'x' })).status, 403);

    // sign in with the linked Telegram
    const anon = new Client();
    assert.equal((await anon.call<{ enabled: boolean }>('GET', '/auth/telegram/config')).data.enabled, true);
    const start = await anon.call<{ token: string; url: string }>('POST', '/auth/telegram/start');
    assert.equal((await anon.call<{ status: string }>('GET', `/auth/telegram/poll?token=${start.data.token}`)).data.status, 'pending');
    await webhook({ message: { chat: { id: 999, type: 'private' }, text: `/start l_${start.data.token}` } });
    assert.ok(textTo('999').some((t) => t.includes('ulanmagan')), 'an unlinked chat cannot confirm a login');
    await webhook({ message: { chat: { id: 111, type: 'private' }, text: `/start l_${start.data.token}` } });
    const ask = sent.filter((s) => s.method === 'sendMessage' && s.body.chat_id === '111' && s.body.reply_markup).pop();
    assert.match(String(ask?.body.text), /IP:/, 'the confirmation shows where the request came from');
    assert.equal((await anon.call<{ status: string }>('GET', `/auth/telegram/poll?token=${start.data.token}`)).data.status, 'pending', 'asking is not confirming');
    await webhook({ callback_query: { id: 'cb1', data: `y_${start.data.token}`, message: { chat: { id: 111, type: 'private' } } } });
    const done = await anon.call<{ status: string; user: { username: string } }>('GET', `/auth/telegram/poll?token=${start.data.token}`);
    assert.deepEqual([done.data.status, done.data.user.username], ['done', 'tg3']);
    assert.equal((await anon.call('GET', '/auth/me')).status, 200);
    assert.equal((await new Client().call<{ status: string }>('GET', `/auth/telegram/poll?token=${start.data.token}`)).data.status, 'expired', 'a confirmed code works once');

    // reminder after the shift ends: only unmarked workers, once per shift
    const ended = lastEndedShift(new Date());
    await ShiftAssignment.create({ ...ended, brigade: 3 });
    const noSecret = await fetch(`${base}/telegram/cron`);
    assert.equal(noSecret.status, 403);
    const cron = () => fetch(`${base}/telegram/cron`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).then((r) => r.json() as Promise<{ data: { brigade: number; unmarked: number; sent: number; skipped: string | null } }>);
    const first = await cron();
    assert.deepEqual([first.data.brigade, first.data.unmarked, first.data.sent], [3, 1, 1]);
    assert.ok(textTo('111').some((t) => t.includes('Tabel eslatmasi') && t.includes('1 ta')));
    assert.equal((await cron()).data.skipped, 'duplicate');

    // daily backup: encrypted, sent as a file to the linked superadmin, readable only with the password
    const backup = () => fetch(`${base}/telegram/backup`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).then((r) => r.json() as Promise<{ data: { sent?: number; skipped?: string } }>);
    assert.equal((await fetch(`${base}/telegram/backup`)).status, 403);
    assert.equal((await backup()).data.skipped, 'BACKUP_PASSWORD sozlanmagan');
    process.env.BACKUP_PASSWORD = 'backup-password-for-tests';
    assert.match((await backup()).data.skipped ?? '', /superadmin/, 'nobody to send it to yet');
    const adminLink = await admin.call<{ url: string }>('POST', '/telegram/link');
    await webhook({ message: { chat: { id: 777, type: 'private' }, text: `/start u_${tokenOf(adminLink.data.url)}` } });
    assert.equal((await backup()).data.sent, 1);
    const upload = sent.filter((s) => s.method === 'sendDocument' && s.body.chat_id === '777').pop();
    assert.ok(upload, 'the file went to the superadmin chat');
    const file = Buffer.from(await (upload.body.document as Blob).arrayBuffer());
    const { readBackup, parseDump } = await import('./services/backup.js');
    assert.throws(() => readBackup(file, 'wrong-password-wrong'), /Parol/);
    const restored = parseDump(readBackup(file, 'backup-password-for-tests'));
    assert.ok((restored.get('users') ?? []).some((u) => u.username === 'tg3'), 'users are in the dump');
    assert.ok(!restored.has('telegramtokens') && !restored.has('reminderlogs'), 'short-lived collections are skipped');

    // every change is announced to the administrator: in the app always, in Telegram once the chat is linked
    const added = await brig.call('POST', '/attendance/workers', { brigade: 3, fullName: 'Xabar Ishchi', position: 'Оператор' });
    assert.equal(added.status, 201);
    assert.ok(textTo('777').some((t) => t.includes("Xodim qo'shildi") && t.includes('Xabar Ishchi')), 'the change reached the superadmin chat');
    const inbox = await admin.call<{ unread: number; items: { title: string; body: string; read: boolean }[] }>('GET', '/notifications');
    assert.equal(inbox.status, 200);
    assert.ok(inbox.data.items.some((n) => n.title === "Xodim qo'shildi" && n.body.includes('Xabar Ishchi') && !n.read));
    assert.ok(inbox.data.unread > 0);
    // A brigadier has a bell too (the alerts can reach brigadiers), but it holds only what was sent to him, never the administrators' notices.
    const brigInbox = await brig.call<{ items: { title: string }[] }>('GET', '/notifications');
    assert.equal(brigInbox.status, 200);
    assert.ok(!brigInbox.data.items.some((n) => n.title === "Xodim qo'shildi"), "the administrators' notices stay with the administrators");
    assert.equal((await admin.call<{ marked: number }>('POST', '/notifications/read', {})).data.marked, inbox.data.unread);
    assert.equal((await admin.call<{ unread: number }>('GET', '/notifications')).data.unread, 0);
    // the administrator's own change is not announced back to the administrator
    const messagesBefore = sent.filter((s) => s.method === 'sendMessage' && s.body.chat_id === '777').length;
    assert.equal((await admin.call('POST', '/attendance/workers', { brigade: 3, fullName: 'Admin Ishchi', position: 'Оператор' })).status, 201);
    assert.equal((await admin.call<{ unread: number }>('GET', '/notifications')).data.unread, 0);
    assert.equal(sent.filter((s) => s.method === 'sendMessage' && s.body.chat_id === '777').length, messagesBefore);

    // the administrator's phone: a push token is registered, every notice is pushed to it, sign-out removes it
    const pushToken = 'ExponentPushToken[test-phone-1]';
    assert.equal((await admin.call('PUT', '/notifications/push-token', { token: 'not-a-token' })).status, 400);
    // A brigadier's phone registers too (the alerts reach brigadiers); it is signed out again so it stays out of the pushes below.
    const brigToken = 'ExponentPushToken[test-phone-brig]';
    assert.equal((await brig.call('PUT', '/notifications/push-token', { token: brigToken })).status, 200);
    assert.equal((await brig.call('DELETE', `/notifications/push-token?token=${encodeURIComponent(brigToken)}`)).status, 200);
    assert.equal((await admin.call('PUT', '/notifications/push-token', { token: pushToken })).status, 200);
    assert.equal((await brig.call('POST', '/attendance/workers', { brigade: 3, fullName: 'Push Ishchi', position: 'Оператор' })).status, 201);
    assert.ok(pushed.some((p) => p.to === pushToken && p.title === "Xodim qo'shildi" && p.body.includes('Push Ishchi')), 'the notice was pushed to the phone');
    assert.equal((await admin.call('DELETE', `/notifications/push-token?token=${encodeURIComponent(pushToken)}`)).status, 200);
    const pushedBefore = pushed.length;
    assert.equal((await brig.call('POST', '/attendance/workers', { brigade: 3, fullName: 'Push Ishchi 2', position: 'Оператор' })).status, 201);
    assert.equal(pushed.length, pushedBefore, 'a removed phone gets nothing');

    // the daily summary: only the superadmin sends it, it reaches the app and Telegram, and the cron sends it once a day
    assert.equal((await brig.call('POST', '/telegram/summary')).status, 403);
    assert.equal((await admin.call('POST', '/telegram/summary')).status, 200);
    assert.ok(textTo('777').some((t) => t.includes('Kunlik xulosa') && t.includes('Ishlab chiqarildi') && t.includes('Sotuv')), 'the summary reached the superadmin chat');
    const inboxAfter = await admin.call<{ items: { title: string; body: string }[] }>('GET', '/notifications');
    assert.ok(inboxAfter.data.items.some((n) => n.title.startsWith('Kunlik xulosa') && n.body.includes('Omborda tayyor mahsulot')));
    const summaryCron = () => fetch(`${base}/telegram/summary`, { headers: { authorization: 'Bearer cron-secret-for-tests' } });
    assert.equal((await fetch(`${base}/telegram/summary`)).status, 403, 'the cron endpoint is closed without the secret');
    const firstRun = (await (await summaryCron()).json()) as { data: { skipped: string | null } };
    const secondRun = (await (await summaryCron()).json()) as { data: { skipped: string | null } };
    assert.deepEqual([firstRun.data.skipped, secondRun.data.skipped], [null, 'duplicate']);

    // the superadmin's bot check: token, webhook, a test message to the own chat, the cron secret
    type Check = { id: string; ok: boolean; detail: string };
    const runTest = async () => (await admin.call<{ ok: boolean; checks: Check[] }>('POST', '/telegram/test')).data;
    const okOf = (result: { checks: Check[] }, id: string) => result.checks.find((c) => c.id === id)?.ok;
    assert.equal((await brig.call('POST', '/telegram/test')).status, 403, 'only the superadmin tests the bot');
    const host = new URL(base).host;
    replies.getMe = { ok: true, result: { username: 'basalt_test_bot' } };
    const unhooked = await runTest();
    assert.deepEqual([unhooked.ok, okOf(unhooked, 'token'), okOf(unhooked, 'webhook'), okOf(unhooked, 'message')], [false, true, false, true], 'no webhook yet');
    replies.getWebhookInfo = { ok: true, result: { url: `https://${host}/api/telegram/webhook`, pending_update_count: 0 } };
    const healthy = await runTest();
    assert.deepEqual([healthy.ok, healthy.checks.length], [true, 4]);
    assert.ok(textTo('777').some((t) => t.includes('test xabari')), 'the test message reached the superadmin chat');
    replies.getWebhookInfo = { ok: true, result: { url: `https://${host}/api/telegram/webhook`, last_error_date: Math.floor(Date.now() / 1000), last_error_message: 'Connection timed out' } };
    const failing = await runTest();
    assert.equal(okOf(failing, 'webhook'), false);
    assert.match(failing.checks.find((c) => c.id === 'webhook')?.detail ?? '', /Connection timed out/);
    replies.getWebhookInfo = { ok: true, result: { url: 'https://elsewhere.example/api/telegram/webhook' } };
    assert.equal(okOf(await runTest(), 'webhook'), false, 'connected to another address');
    replies.getMe = { ok: false, description: 'Unauthorized' };
    const badToken = await runTest();
    assert.deepEqual([badToken.ok, badToken.checks.length, badToken.checks[0].detail], [false, 1, 'Unauthorized']);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.BACKUP_PASSWORD;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_USERNAME;
    delete process.env.CRON_SECRET;
  }
});

test('spares: the internal warehouse is kept by its owner, balances never go below zero, the directors only read', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const login = async (username: string, role: string): Promise<Client> => {
    assert.equal((await admin.call('POST', '/users', { username, fullName: `Ichki ${role}`, password: 'secret12', role })).status, 201);
    const client = new Client();
    assert.equal((await client.call('POST', '/auth/login', { username, password: 'secret12' })).status, 200);
    return client;
  };
  const [owner, director, ceo, manager] = [await login('sklad-ega', 'spares'), await login('sklad-dir', 'director'), await login('sklad-ceo', 'ceo'), await login('sklad-omb', 'warehouse')];

  type Item = { id: string; name: string; unit: string; active: boolean; opening: number; in: number; out: number; closing: number; balance: number };
  type Move = { id: string; kind: string; qty: number; itemName: string };
  const month = async (client: Client, ym = 'year=2029&month=3') => (await client.call<{ items: Item[]; moves: Move[] }>('GET', `/spares?${ym}`)).data;
  const figures = (item: Item | undefined) => [item?.opening, item?.in, item?.out, item?.closing, item?.balance];

  // the owner keeps his own list: names are unique whatever the case, units are free text
  const bearing = await owner.call<{ id: string }>('POST', '/spares/items', { name: 'Podshipnik 6205', unit: 'dona' });
  assert.equal(bearing.status, 200, JSON.stringify(bearing.error));
  assert.equal((await owner.call('POST', '/spares/items', { name: 'PODSHIPNIK 6205', unit: 'dona' })).error?.code, 'CONFLICT');
  const cable = await owner.call<{ id: string }>('POST', '/spares/items', { name: 'Kabel', unit: 'metr' });
  const move = (item: string, date: string, kind: string, qty: number, extra: Record<string, unknown> = {}) => ({ item, date, kind, qty, party: '', note: '', ...extra });
  const received = await owner.call<{ id: string }>('POST', '/spares/moves', move(bearing.data.id, '2029-03-02', 'in', 10, { party: "Ta'minotchi" }));
  assert.equal(received.status, 200, JSON.stringify(received.error));
  const issued = await owner.call<{ id: string }>('POST', '/spares/moves', move(bearing.data.id, '2029-03-05', 'out', 4, { party: '2-brigada' }));
  assert.equal((await owner.call('POST', '/spares/moves', move(cable.data.id, '2029-03-02', 'in', 12.5))).status, 200);
  assert.equal((await owner.call('POST', '/spares/moves', move(cable.data.id, '2029-03-03', 'out', 2.25))).status, 200);

  // opening, receipts, issues and closing of the month; the next month starts with the closing balance
  const march = await month(owner);
  assert.deepEqual(figures(march.items.find((i) => i.id === bearing.data.id)), [0, 10, 4, 6, 6]);
  assert.deepEqual(figures(march.items.find((i) => i.id === cable.data.id)), [0, 12.5, 2.25, 10.25, 10.25]);
  assert.equal(march.moves.length, 4);
  assert.deepEqual(figures((await month(owner, 'year=2029&month=4')).items.find((i) => i.id === bearing.data.id)), [6, 0, 0, 6, 6]);

  // a balance never goes below zero: not by an issue, an earlier issue, a smaller receipt or a deleted receipt
  assert.equal((await owner.call('POST', '/spares/moves', move(bearing.data.id, '2029-03-06', 'out', 7))).error?.code, 'CONFLICT');
  assert.equal((await owner.call('POST', '/spares/moves', move(bearing.data.id, '2029-03-01', 'out', 1))).error?.code, 'CONFLICT');
  assert.equal((await owner.call('PUT', `/spares/moves/${received.data.id}`, move(bearing.data.id, '2029-03-02', 'in', 3))).error?.code, 'CONFLICT');
  assert.equal((await owner.call('DELETE', `/spares/moves/${received.data.id}`)).error?.code, 'CONFLICT');
  assert.equal((await owner.call('PUT', `/spares/moves/${issued.data.id}`, move(cable.data.id, '2029-03-05', 'out', 4))).status, 400, 'a move keeps its item');
  assert.equal((await owner.call('PUT', `/spares/moves/${issued.data.id}`, move(bearing.data.id, '2029-03-05', 'out', 10))).status, 200, 'issuing everything is fine');
  assert.equal((await owner.call('DELETE', `/spares/moves/${issued.data.id}`)).status, 200);
  assert.deepEqual(figures((await month(owner)).items.find((i) => i.id === bearing.data.id)), [0, 10, 0, 10, 10]);

  // a fractional quantity of a kilogram item is kept; a deactivated item with stock stays listed
  assert.equal((await owner.call('PUT', `/spares/items/${cable.data.id}`, { name: 'Kabel', unit: 'metr', active: false })).status, 200);
  assert.ok((await month(owner)).items.some((i) => i.id === cable.data.id && !i.active));

  // who sees it: the directors read, the owner and the admin write, nobody else gets in
  assert.deepEqual([(await director.call('GET', '/spares?year=2029&month=3')).status, (await ceo.call('GET', '/spares?year=2029&month=3')).status], [200, 200]);
  assert.equal((await director.call('POST', '/spares/items', { name: 'X', unit: 'dona' })).status, 403);
  assert.equal((await ceo.call('POST', '/spares/moves', move(bearing.data.id, '2029-03-09', 'in', 1))).status, 403);
  assert.equal((await manager.call('GET', '/spares?year=2029&month=3')).status, 403);
  assert.equal((await admin.call('POST', '/spares/moves', move(bearing.data.id, '2029-03-09', 'in', 1))).status, 200);
  for (const path of ['/warehouse/stock?date=2029-03-09', '/dashboard?year=2029&month=3', '/sales?year=2029&month=3', '/users']) {
    assert.equal((await owner.call('GET', path)).status, 403, `${path} is closed to the warehouse owner`);
  }
});

test('i18n: edited texts are public to read, only the superadmin writes, errors name their translation key', async () => {
  const anon = new Client();
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  assert.equal((await admin.call('POST', '/users', { username: 'tarjima-brig', fullName: 'Tarjima', password: 'secret12', role: 'warehouse' })).status, 201);
  const keeper = new Client();
  assert.equal((await keeper.call('POST', '/auth/login', { username: 'tarjima-brig', password: 'secret12' })).status, 200);

  type Overrides = { overrides: Record<'uz' | 'uzc' | 'ru' | 'en', Record<string, string>> };
  const read = async (client: Client) => (await client.call<Overrides>('GET', '/i18n')).data.overrides;
  assert.deepEqual(await read(anon), { uz: {}, uzc: {}, ru: {}, en: {} }, 'readable before sign-in, nothing edited yet');

  // the superadmin edits, the edit is stored per language and shows for everyone
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'ru', key: 'nav.home', value: '  Главная страница  ' })).status, 200);
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'en', key: 'nav.home', value: 'Dashboard' })).status, 200);
  assert.deepEqual(await read(anon), { uz: {}, uzc: {}, ru: { 'nav.home': 'Главная страница' }, en: { 'nav.home': 'Dashboard' } });
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'ru', key: 'nav.home', value: 'Главная' })).status, 200);
  assert.equal((await read(keeper)).ru['nav.home'], 'Главная', 'a second save replaces the first');

  // an empty value and the reset both bring the default back
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'en', key: 'nav.home', value: '   ' })).status, 200);
  assert.equal((await admin.call('DELETE', '/i18n?lang=ru&key=nav.home')).status, 200);
  assert.deepEqual(await read(anon), { uz: {}, uzc: {}, ru: {}, en: {} });

  // nobody but the superadmin writes; bad input is refused
  assert.equal((await keeper.call('PUT', '/i18n', { lang: 'ru', key: 'nav.home', value: 'X' })).status, 403);
  assert.equal((await keeper.call('DELETE', '/i18n?lang=ru&key=nav.home')).status, 403);
  assert.equal((await anon.call('PUT', '/i18n', { lang: 'ru', key: 'nav.home', value: 'X' })).status, 401);
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'de', key: 'nav.home', value: 'X' })).status, 400, 'unknown language');
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'ru', key: 'bad key!', value: 'X' })).status, 400, 'key with spaces');
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'ru', key: 'nav.home', value: 'x'.repeat(2001) })).status, 400, 'too long');

  // an error names its translation key next to the Uzbek fallback text
  const wrong = await anon.call('POST', '/auth/login', { username: 'admin', password: 'wrong' });
  assert.deepEqual([wrong.status, wrong.error?.messageKey, wrong.error?.message], [401, 'err.badLogin', "Login yoki parol noto'g'ri"]);
  assert.equal((await anon.call('GET', '/catalog')).error?.messageKey, 'err.signIn');
  assert.equal((await keeper.call('GET', '/users')).error?.messageKey, 'err.noPermission');
  assert.equal((await admin.call('PUT', '/i18n', { lang: 'de', key: 'a', value: 'X' })).error?.messageKey, 'err.validation');
});

test('permissions: the admin grid gives a role or one person more or less, resets, and is closed to everyone else', async () => {
  const admin = new Client();
  assert.equal((await admin.call('POST', '/auth/login', { username: 'admin', password: 'admin-pass-123' })).status, 200);
  const makeUser = async (username: string, role: string) => {
    const created = await admin.call<{ id: string }>('POST', '/users', { username, fullName: username, password: 'secret12', role });
    assert.equal(created.status, 201);
    const client = new Client();
    assert.equal((await client.call('POST', '/auth/login', { username, password: 'secret12' })).status, 200);
    return { id: created.data.id, client };
  };
  const first = await makeUser('perm-hr-1', 'hr');
  const second = await makeUser('perm-hr-2', 'hr');
  const salesPath = '/sales?year=2030&month=1';

  type Grid = { permissions: { key: string }[]; roles: { role: string; customized: boolean; grants: Record<string, string[]> }[]; users: { id: string; overrides: Record<string, string[]> }[] };
  const grid = await admin.call<Grid>('GET', '/permissions');
  assert.equal(grid.status, 200);
  assert.ok(grid.data.permissions.some((p) => p.key === 'sales'));
  assert.ok(!grid.data.roles.some((r) => r.role === 'superadmin'), 'the admin row is never listed');

  // nobody but whoever holds the permission reads or saves the grid
  assert.equal((await first.client.call('GET', '/permissions')).status, 403);
  assert.equal((await first.client.call('PUT', '/permissions/roles/hr', { grants: { sales: ['read'] } })).status, 403);
  assert.equal((await admin.call('PUT', '/permissions/roles/superadmin', { grants: {} })).status, 400, 'the admin keeps everything');

  // by default the HR head has no access to sales
  assert.equal((await first.client.call('GET', salesPath)).status, 403);

  // a role grant opens it for everyone in that role, at once, read only
  const saved = await admin.call<Grid>('PUT', '/permissions/roles/hr', { grants: { sales: ['read'], bogus: ['read'] } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.roles.find((r) => r.role === 'hr')?.grants.sales, ['read']);
  assert.equal(saved.data.roles.find((r) => r.role === 'hr')?.customized, true);
  assert.equal((await first.client.call('GET', salesPath)).status, 200);
  assert.equal((await second.client.call('GET', salesPath)).status, 200);
  assert.equal((await first.client.call('POST', '/sales', {})).status, 403, 'read does not give create');
  const me = await first.client.call<{ user: { permissions: Record<string, string[]> } }>('GET', '/auth/me');
  assert.deepEqual(me.data.user.permissions.sales, ['read']);

  // one person gets more than the role; the other does not
  const own = await admin.call<Grid>('PUT', `/permissions/users/${first.id}`, { grants: { sales: ['read'], spares: ['read'] } });
  assert.equal(own.status, 200);
  assert.deepEqual(own.data.users.find((u) => u.id === first.id)?.overrides, { spares: ['read'] }, 'only the difference from the role is kept');
  assert.equal((await first.client.call('GET', '/spares?year=2030&month=1')).status, 200);
  assert.equal((await second.client.call('GET', '/spares?year=2030&month=1')).status, 403);

  // the person follows the role again, and the role goes back to its defaults
  assert.equal((await admin.call('PUT', `/permissions/users/${first.id}`, { grants: null })).status, 200);
  assert.equal((await first.client.call('GET', '/spares?year=2030&month=1')).status, 403);
  const back = await admin.call<Grid>('DELETE', '/permissions/roles/hr');
  assert.equal(back.data.roles.find((r) => r.role === 'hr')?.customized, false);
  assert.equal((await second.client.call('GET', salesPath)).status, 403);
});
