// Shift approval by the warehouse manager and fingerprint / face sign-in, against a throwaway MongoDB.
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
  process.env.MONGODB_URI = mongo.getUri('basaltium-approval-test');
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

type Reply<T> = { status: number; data: T; error?: { code: string; message: string; messageKey?: string } };

/** A signed-in caller: a browser (cookie) or the mobile app (bearer token and the `x-client` header). */
class Client {
  cookie = '';
  token = '';
  constructor(private readonly mobile = false) {}
  async call<T = unknown>(method: string, path: string, body?: unknown): Promise<Reply<T>> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.cookie) headers.cookie = this.cookie;
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (this.mobile) headers['x-client'] = 'mobile';
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const json = (await res.json()) as { data: T; error?: Reply<T>['error'] };
    return { status: res.status, data: json.data, error: json.error };
  }
  async login(username: string, password: string): Promise<Reply<{ token?: string }>> {
    const reply = await this.call<{ token?: string }>('POST', '/auth/login', { username, password });
    if (this.mobile && reply.data.token) this.token = reply.data.token;
    return reply;
  }
}

async function adminClient(): Promise<Client> {
  const admin = new Client();
  assert.equal((await admin.login('admin', 'admin-pass-123')).status, 200);
  return admin;
}

interface ApprovalList {
  enabled: boolean;
  items: { id: string; status: string; digest: string; packs: number; lines: { name: string; packs: number }[] }[];
}

test('a shift counts only after the warehouse manager approved it', async () => {
  const admin = await adminClient();
  const catalog = await admin.call<{ products: { id: string; name: string }[] }>('GET', '/catalog');
  const product = catalog.data.products[0];
  const date = '2028-06-10';
  const save = (qty: number) => admin.call('PUT', '/shift-reports', { date, shift: 'day', brigade: 2, raw_use: {}, product_out: { [product.id]: qty } });
  /** Packs of the product in the month's brigade-2 product sheet (the monthly report). */
  const reported = async (): Promise<number> => {
    const sheet = await admin.call<{ rows: { name: string; packs: number }[] }>('GET', '/reports/2028/6/brigade-product?brigade=2');
    return sheet.data.rows.find((r) => r.name === product.name)?.packs ?? 0;
  };

  assert.equal((await admin.call<{ shiftApproval: boolean }>('GET', '/features')).data.shiftApproval, false);
  assert.equal((await save(10)).status, 200);
  assert.equal(await reported(), 10, 'with the feature off every saved pack counts');
  assert.equal((await admin.call<ApprovalList>('GET', '/shift-approvals')).data.items.length, 0);

  for (const [username, role] of [['ombor', 'warehouse'], ['brig1', 'brigadier']] as const) {
    const created = await admin.call('POST', '/users', { username, fullName: username, password: 'secret12', role, ...(role === 'brigadier' ? { brigade: 1 } : {}) });
    assert.equal(created.status, 201);
  }
  const manager = new Client();
  assert.equal((await manager.login('ombor', 'secret12')).status, 200);
  const brigadier = new Client();
  assert.equal((await brigadier.login('brig1', 'secret12')).status, 200);
  assert.equal((await manager.call('PUT', '/features', { biometricEnabled: true, shiftApproval: true })).status, 403, 'only the administrator switches it');
  assert.equal((await admin.call('PUT', '/features', { biometricEnabled: true, shiftApproval: true })).status, 200);

  // Saving makes a pending request: its packs leave the monthly report until it is approved.
  assert.equal((await save(12)).status, 200);
  assert.equal(await reported(), 0, 'a pending shift stays out of the monthly report');
  const pending = await manager.call<ApprovalList>('GET', '/shift-approvals');
  assert.equal(pending.status, 200);
  assert.equal(pending.data.items.length, 1);
  const [request] = pending.data.items;
  assert.equal(request.status, 'pending');
  assert.equal(request.packs, 12);
  assert.equal((await brigadier.call('GET', '/shift-approvals')).status, 403, 'a brigadier does not decide');
  assert.equal((await brigadier.call('PUT', `/shift-approvals/${request.id}`, { decision: 'approved', digest: request.digest })).status, 403);

  // A decision for figures other than the ones on screen is refused.
  const stale = await manager.call('PUT', `/shift-approvals/${request.id}`, { decision: 'approved', digest: '0'.repeat(8) });
  assert.equal(stale.status, 409);
  const approved = await manager.call<{ status: string }>('PUT', `/shift-approvals/${request.id}`, { decision: 'approved', digest: request.digest });
  assert.equal(approved.status, 200, JSON.stringify(approved.error));
  assert.equal(approved.data.status, 'approved');
  assert.equal(await reported(), 12, 'an approved shift is counted');
  assert.equal((await manager.call('PUT', `/shift-approvals/${request.id}`, { decision: 'rejected', digest: request.digest })).status, 409, 'decided once');

  // Saving the same figures again changes nothing; changed figures need a new approval.
  assert.equal((await save(12)).status, 200);
  assert.equal(await reported(), 12);
  assert.equal((await save(5)).status, 200);
  assert.equal(await reported(), 0, 'a changed shift waits again');
  const again = (await manager.call<ApprovalList>('GET', '/shift-approvals?status=pending')).data.items[0];
  assert.equal(again.packs, 5);
  const rejected = await manager.call<{ status: string }>('PUT', `/shift-approvals/${again.id}`, { decision: 'rejected', digest: again.digest, note: 'Soni noto‘g‘ri' });
  assert.equal(rejected.data.status, 'rejected');
  assert.equal(await reported(), 0, 'a rejected shift is not counted');

  // Switched off, everything counts again.
  assert.equal((await admin.call('PUT', '/features', { biometricEnabled: true, shiftApproval: false })).status, 200);
  assert.equal(await reported(), 5);
});

test('fingerprint sign-in follows the global switch and the permission grid, and only on the phone', async () => {
  const admin = await adminClient();
  const created = await admin.call<{ id: string }>('POST', '/users', { username: 'worker1', fullName: 'Worker One', password: 'secret12', role: 'warehouse' });
  assert.equal(created.status, 201);

  const phone = new Client(true);
  assert.equal((await phone.login('worker1', 'secret12')).status, 200);
  const status = await phone.call<{ enabled: boolean; allowed: boolean }>('GET', '/auth/biometric');
  assert.deepEqual([status.data.enabled, status.data.allowed], [true, false], 'nobody but the administrator has it until the grid says so');
  assert.equal((await phone.call('POST', '/auth/biometric/enroll', { label: 'Phone' })).status, 403);

  // The administrator allows this person.
  assert.equal((await admin.call('PUT', `/permissions/users/${created.data.id}`, { grants: { biometric: ['update'] } })).status, 200);
  assert.equal((await phone.call<{ allowed: boolean }>('GET', '/auth/biometric')).data.allowed, true);
  const browser = new Client();
  assert.equal((await browser.login('worker1', 'secret12')).status, 200);
  assert.equal((await browser.call('POST', '/auth/biometric/enroll', {})).status, 403, 'the website cannot turn it on');
  const enrolled = await phone.call<{ deviceToken: string }>('POST', '/auth/biometric/enroll', { label: 'Phone' });
  assert.equal(enrolled.status, 200, JSON.stringify(enrolled.error));
  const deviceToken = enrolled.data.deviceToken;

  const signIn = (client: Client, secret: string) => client.call<{ token?: string; user?: { username: string } }>('POST', '/auth/biometric/login', { deviceToken: secret });
  const fresh = new Client(true);
  const ok = await signIn(fresh, deviceToken);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user?.username, 'worker1');
  assert.ok(ok.data.token);
  assert.equal((await signIn(new Client(), deviceToken)).status, 403, 'the website cannot use it');
  assert.equal((await signIn(new Client(true), 'x'.repeat(43))).status, 401);

  // The administrator switches it off for everyone, then on again.
  assert.equal((await admin.call('PUT', '/features', { biometricEnabled: false, shiftApproval: false })).status, 200);
  const off = await signIn(new Client(true), deviceToken);
  assert.equal(off.status, 403);
  assert.equal(off.error?.messageKey, 'err.biometricOff');
  assert.equal((await admin.call('PUT', '/features', { biometricEnabled: true, shiftApproval: false })).status, 200);
  assert.equal((await signIn(new Client(true), deviceToken)).status, 200);

  // Taking the grant away stops it for this person.
  assert.equal((await admin.call('PUT', `/permissions/users/${created.data.id}`, { grants: { biometric: [] } })).status, 200);
  assert.equal((await signIn(new Client(true), deviceToken)).status, 403);
  assert.equal((await admin.call('PUT', `/permissions/users/${created.data.id}`, { grants: { biometric: ['update'] } })).status, 200);

  // The person turns it off on the phone; a new password ends it everywhere.
  assert.equal((await phone.call<{ removed: number }>('POST', '/auth/biometric/revoke', { deviceToken })).data.removed, 1);
  assert.equal((await signIn(new Client(true), deviceToken)).status, 401);
  const second = (await phone.call<{ deviceToken: string }>('POST', '/auth/biometric/enroll', {})).data.deviceToken;
  assert.equal((await signIn(new Client(true), second)).status, 200);
  assert.equal((await phone.call('PUT', '/auth/password', { currentPassword: 'secret12', newPassword: 'secret-456' })).status, 200);
  assert.equal((await signIn(new Client(true), second)).status, 401, 'a new password ends the fingerprint sign-in');

  // The administrator may use it from the start.
  const adminPhone = new Client(true);
  assert.equal((await adminPhone.login('admin', 'admin-pass-123')).status, 200);
  assert.equal((await adminPhone.call('POST', '/auth/biometric/enroll', {})).status, 200);
});
