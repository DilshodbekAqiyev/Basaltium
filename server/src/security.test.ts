// Request-level security: headers, cross-site checks, password rules, cookie flags, hash renewal and rate limits.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

before(async () => {
  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('basaltium-security-test');
  process.env.SUPERADMIN_PASSWORD = 'admin-pass-123';
  const { createApp } = await import('./app.js');
  server = createApp().listen(0);
  const port = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}/api`;
});

after(async () => {
  server?.close();
  const { disconnectDb } = await import('./db.js');
  await disconnectDb();
  await mongo?.stop();
});

async function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

const adminLogin = { username: 'admin', password: 'admin-pass-123' };

test('every API answer carries the security headers', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  assert.ok(res.headers.get('permissions-policy'));
});

test('a state-changing call from another site is refused, one from this site is not', async () => {
  const evil = await post('/auth/login', adminLogin, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);
  const nullOrigin = await post('/auth/login', adminLogin, { origin: 'null' });
  assert.equal(nullOrigin.status, 403);
  const sameSite = await post('/auth/login', adminLogin, { 'sec-fetch-site': 'same-site' });
  assert.equal(sameSite.status, 403);
  const crossSite = await post('/auth/login', adminLogin, { 'sec-fetch-site': 'cross-site' });
  assert.equal(crossSite.status, 403);
  const host = new URL(base).host;
  const own = await post('/auth/login', { username: 'admin', password: 'wrong-pass-1' }, { origin: `http://${host}`, 'sec-fetch-site': 'same-origin' });
  assert.equal(own.status, 401);
});

test('the session cookie is HttpOnly and SameSite=Strict', async () => {
  const res = await post('/auth/login', adminLogin);
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie') ?? '';
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
});

test('passwords need 8 characters with a letter and a digit', async () => {
  const login = await post('/auth/login', adminLogin);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  const create = (password: string, username: string): Promise<Response> =>
    post('/users', { username, fullName: 'Test', password, role: 'brigadier', brigade: 1 }, { cookie });
  assert.equal((await create('abc123', 'pw-short')).status, 400);
  assert.equal((await create('abcdefgh', 'pw-nodigit')).status, 400);
  assert.equal((await create('12345678', 'pw-noletter')).status, 400);
  assert.equal((await create('abcd1234', 'pw-common')).status, 400);
  assert.equal((await create('Admin123', 'pw-common2')).status, 400);
  assert.equal((await create('tulip-77-river', 'pw-good')).status, 201);
});

test('signing out refuses the token from then on', async () => {
  const login = await post('/auth/login', adminLogin);
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  const me = (): Promise<Response> => fetch(`${base}/auth/me`, { headers: { cookie } });
  assert.equal((await me()).status, 200);
  assert.equal((await post('/auth/logout', {}, { cookie })).status, 200);
  // The copied cookie still looks valid (not expired), but the server remembers it was signed out.
  assert.equal((await me()).status, 401);
  // Signing in again gives a fresh, working token.
  const again = await post('/auth/login', adminLogin);
  const fresh = (again.headers.get('set-cookie') ?? '').split(';')[0];
  assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie: fresh } })).status, 200);
});

test('ten wrong passwords block the login and tell the administrators', async () => {
  const { connectDb } = await import('./db.js');
  const { Notification } = await import('./models/Notification.js');
  await connectDb();
  for (let i = 0; i < 10; i += 1) assert.equal((await post('/auth/login', { username: 'victim', password: `wrong-pass-${i}` })).status, 401);
  assert.equal((await post('/auth/login', { username: 'victim', password: 'wrong-pass-x' })).status, 429);
  const notice = await Notification.findOne({ action: 'login_blocked' }).lean();
  assert.ok(notice, 'the administrators got a notice');
  assert.match(notice?.body ?? '', /victim/);
});

test('an older password hash is renewed at the next sign-in', async () => {
  const { connectDb } = await import('./db.js');
  const { User } = await import('./models/User.js');
  await connectDb();
  await User.create({ username: 'legacy', fullName: 'Legacy', passwordHash: await bcrypt.hash('legacy-pass1', 10), role: 'brigadier', brigade: 1 });
  const res = await post('/auth/login', { username: 'legacy', password: 'legacy-pass1' });
  assert.equal(res.status, 200);
  const row = await User.findOne({ username: 'legacy' }).select('+passwordHash').lean();
  assert.equal(bcrypt.getRounds(row?.passwordHash ?? ''), 12);
});

test('consumeLimit stops the call that passes the limit', async () => {
  const { connectDb } = await import('./db.js');
  const { consumeLimit } = await import('./lib/security.js');
  await connectDb();
  await consumeLimit('unit-test', 3, 60_000);
  await consumeLimit('unit-test', 3, 60_000);
  await consumeLimit('unit-test', 3, 60_000);
  await assert.rejects(consumeLimit('unit-test', 3, 60_000), { code: 'RATE_LIMITED' });
  // Another key is counted apart.
  await consumeLimit('unit-test-other', 3, 60_000);
});

test('ipRateLimit stops an address that floods the API', async () => {
  const { ipRateLimit } = await import('./lib/security.js');
  const limiter = ipRateLimit(2, 60_000);
  const headers: Record<string, string> = {};
  const req = { ip: '203.0.113.7' } as never;
  const res = { setHeader: (name: string, value: string) => (headers[name] = value) } as never;
  let passed = 0;
  const next = (): void => {
    passed += 1;
  };
  limiter(req, res, next);
  limiter(req, res, next);
  assert.throws(() => limiter(req, res, next), { code: 'RATE_LIMITED' });
  assert.equal(passed, 2);
  assert.ok(headers['Retry-After']);
});
