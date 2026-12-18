// The administrator's alert rules (recipients, thresholds, delay) and the three warnings they drive, against a throwaway MongoDB.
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
  process.env.MONGODB_URI = mongo.getUri('basaltium-alerts-test');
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

interface AlertsReply {
  config: {
    lowStock: { enabled: boolean; recipients: string[] | null; coverDays: number };
    normDeviation: { enabled: boolean; recipients: string[] | null; thresholdPct: number };
    lateShift: { enabled: boolean; delayMinutes: number };
  };
  candidates: { id: string; username: string }[];
}

interface Inbox {
  unread: number;
  items: { title: string; body: string }[];
}

async function inbox(client: Client): Promise<Inbox['items']> {
  const reply = await client.call<Inbox>('GET', '/notifications');
  assert.equal(reply.status, 200, JSON.stringify(reply.data));
  return reply.data.items;
}

test('the rules default sensibly, only the administrator saves them, and a bad value is refused', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const first = await admin.call<AlertsReply>('GET', '/alerts');
  assert.equal(first.status, 200);
  assert.deepEqual(first.data.config.lowStock, { enabled: true, recipients: null, coverDays: 3 });
  assert.equal(first.data.config.lateShift.delayMinutes, 60);

  assert.equal((await admin.call('POST', '/users', { username: 'brig3', fullName: 'Brigadir 3', password: 'secret12', role: 'brigadier', brigade: 3 })).status, 201);
  const brigadier = await signedIn('brig3', 'secret12');
  assert.equal((await brigadier.call('GET', '/alerts')).status, 403);
  assert.equal((await brigadier.call('PUT', '/alerts', first.data.config)).status, 403);

  const bad = { ...first.data.config, lateShift: { enabled: true, delayMinutes: -5 } };
  assert.equal((await admin.call('PUT', '/alerts', bad)).status, 400);
  const good = { ...first.data.config, lateShift: { enabled: true, delayMinutes: 120 } };
  assert.equal((await admin.call<AlertsReply['config']>('PUT', '/alerts', good)).data.lateShift.delayMinutes, 120);
});

test('a late shift report is chased to the brigade brigadier and the administrator, once, after the admin delay', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const brigadier = await signedIn('brig3', 'secret12');
  const { ShiftAssignment } = await import('./models/Period.js');
  const { checkLateShifts } = await import('./services/lateShift.js');
  const { config: alerts } = (await admin.call<AlertsReply>('GET', '/alerts')).data;

  // The day shift of 2028-07-10 ends at 20:00 factory time (UTC+5).
  await ShiftAssignment.create({ date: '2028-07-10', shift: 'day', brigade: 3 });
  const at = (hhmm: string): Date => new Date(`2028-07-10T${hhmm}:00+05:00`);

  await admin.call('PUT', '/alerts', { ...alerts, lateShift: { enabled: true, delayMinutes: 120 } });
  assert.equal((await checkLateShifts(at('21:30'))).announced, 0, '90 minutes is inside a 120-minute delay');

  await admin.call('PUT', '/alerts', { ...alerts, lateShift: { enabled: true, delayMinutes: 60 } });
  assert.equal((await checkLateShifts(at('21:30'))).announced, 1);
  assert.equal((await checkLateShifts(at('21:45'))).announced, 0, 'one announcement per shift');

  const titles = async (client: Client) => (await inbox(client)).map((i) => i.title);
  assert.ok((await titles(admin)).includes('Smena hisoboti kiritilmagan'));
  assert.ok((await titles(brigadier)).includes('Smena hisoboti kiritilmagan'));

  await admin.call('PUT', '/alerts', { ...alerts, lateShift: { enabled: false, delayMinutes: 60 } });
  await ShiftAssignment.create({ date: '2028-07-11', shift: 'day', brigade: 3 });
  assert.equal((await checkLateShifts(new Date('2028-07-11T21:30:00+05:00'))).announced, 0, 'switched off');
});

test('a shift that used a raw material far above its norm is announced to the chosen people only', async () => {
  const admin = await signedIn('admin', 'admin-pass-123');
  const catalog = await admin.call<{ raws: { id: string; norm: number | null; normDisplay: string }[]; products: { id: string }[] }>('GET', '/catalog');
  const raw = catalog.data.raws.find((r) => r.norm !== null && r.norm > 0 && r.normDisplay === 'number');
  assert.ok(raw, 'the seeded catalog has a raw material with a norm');
  const product = catalog.data.products[0];

  assert.equal((await admin.call('POST', '/users', { username: 'dir1', fullName: 'Direktor', password: 'secret12', role: 'director' })).status, 201);
  assert.equal((await admin.call('POST', '/users', { username: 'wh1', fullName: 'Omborchi', password: 'secret12', role: 'warehouse' })).status, 201);
  const director = await signedIn('dir1', 'secret12');
  const warehouse = await signedIn('wh1', 'secret12');

  const { config: alerts } = (await admin.call<AlertsReply>('GET', '/alerts')).data;
  const save = (date: string, perPackExcess: number) =>
    admin.call('PUT', '/shift-reports', { date, shift: 'day', brigade: 2, raw_use: { [raw.id]: (raw.norm as number) * perPackExcess }, product_out: { [product.id]: 20 } });

  // Default recipients of this warning: the administrator and the directors, not the warehouse manager.
  assert.equal((await save('2028-07-12', 1000)).status, 200);
  const titles = async (client: Client) => (await inbox(client)).map((i) => i.title);
  assert.ok((await titles(admin)).includes("Me'yordan ortiqcha sarf"));
  assert.ok((await titles(director)).includes("Me'yordan ortiqcha sarf"));
  assert.ok(!(await titles(warehouse)).includes("Me'yordan ortiqcha sarf"));

  // The administrator names the warehouse manager alone: the next shift goes to him only.
  const people = (await admin.call<AlertsReply>('GET', '/alerts')).data.candidates;
  const warehouseId = people.find((p) => p.username === 'wh1')?.id as string;
  await admin.call('PUT', '/alerts', { ...alerts, normDeviation: { enabled: true, recipients: [warehouseId], thresholdPct: 10 } });
  assert.equal((await save('2028-07-13', 1000)).status, 200);
  const warehouseTitles = (await inbox(warehouse)).filter((i) => i.title === "Me'yordan ortiqcha sarf");
  assert.equal(warehouseTitles.length, 1);
  const directorTitles = (await inbox(director)).filter((i) => i.title === "Me'yordan ortiqcha sarf");
  assert.equal(directorTitles.length, 1, 'the director got the first shift only');
});
