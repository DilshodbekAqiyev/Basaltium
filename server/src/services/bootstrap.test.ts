// Bootstrap must stay idempotent when serverless cold starts run it concurrently.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mongo: MongoMemoryServer;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.SUPERADMIN_PASSWORD = 'admin-pass-123';
  mongo = await MongoMemoryServer.create();
  const { connectDb } = await import('../db.js');
  await connectDb(mongo.getUri('basaltium-bootstrap-test'));
});

after(async () => {
  const { disconnectDb } = await import('../db.js');
  await disconnectDb();
  await mongo?.stop();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
});

async function models() {
  const [{ runBootstrap }, catalog, { Entry }, { Period }] = await Promise.all([
    import('./bootstrap.js'),
    import('../models/Catalog.js'),
    import('../models/Entry.js'),
    import('../models/Period.js'),
  ]);
  return { runBootstrap, Product: catalog.Product, RawMaterial: catalog.RawMaterial, Entry, Period };
}

test('concurrent bootstrap runs seed the default catalog exactly once', async () => {
  const { runBootstrap, Product, RawMaterial } = await models();
  await Promise.all([runBootstrap(), runBootstrap(), runBootstrap()]);
  await Promise.all([runBootstrap(), runBootstrap()]);
  assert.equal(await RawMaterial.countDocuments(), 17);
  assert.equal(await Product.countDocuments(), 11);
  const names = (await Product.find().lean()).map((p) => p.name);
  assert.equal(new Set(names).size, 11);
});

test('a deployment sets the database up once: later cold starts of the same deployment skip it', async () => {
  const { runBootstrap, Product } = await models();
  await runBootstrap({ deployId: 'deploy-a' });
  assert.equal(await Product.countDocuments(), 11);
  await Product.deleteMany({});
  await runBootstrap({ deployId: 'deploy-a' });
  assert.equal(await Product.countDocuments(), 0, 'same deployment: setup skipped');
  await runBootstrap({ deployId: 'deploy-b' });
  assert.equal(await Product.countDocuments(), 11, 'new deployment: setup runs again');
  const { Counter } = await import('../models/Sale.js');
  const markers = (await Counter.find({ _id: /^bootstrap:/ }).lean()).map((c) => String(c._id));
  assert.deepEqual(markers, ['bootstrap:deploy-b'], 'older deployment markers are removed');
});

const PANEL = { length: 1200, width: 600, thickness: 50, density: 77, perPack: 8, section: 'main' as const, order: 1, active: true };
const USER = new mongoose.Types.ObjectId();
const newIds = (n: number) => Array.from({ length: n }, () => new mongoose.Types.ObjectId());

/** Writes legacy duplicates through the driver: what racing seeders left before the indexes existed. */
async function insertDuplicates(ids: mongoose.Types.ObjectId[]) {
  const { Product } = await models();
  await Product.collection.insertMany(ids.map((_id) => ({ _id, name: 'П-77', ...PANEL })));
}

function entry(item: mongoose.Types.ObjectId, date: string, qty: number) {
  return { date, year: 2026, month: 11, shift: 'day', brigade: 1, kind: 'product_out', item, qty, createdBy: USER, updatedBy: USER };
}

async function productStates(ids: mongoose.Types.ObjectId[]) {
  const { Product } = await models();
  const docs = await Product.find({ _id: { $in: ids } }).sort({ _id: 1 }).lean();
  return docs.map((p) => [String(p._id), p.active]);
}

test('unreferenced duplicates are deleted and the oldest copy is kept', async () => {
  const { runBootstrap, Product, RawMaterial } = await models();
  const ids = newIds(3);
  await insertDuplicates(ids);
  const rawIds = newIds(2);
  await RawMaterial.collection.insertMany(rawIds.map((_id) => ({ _id, name: 'Qum', unit: 'кг', section: 'stone', order: 1, active: true })));

  await Promise.all([runBootstrap(), runBootstrap()]);

  assert.deepEqual(await productStates(ids), [[String(ids[0]), true]]);
  assert.deepEqual((await RawMaterial.find({ _id: { $in: rawIds } }).lean()).map((r) => String(r._id)), [String(rawIds[0])]);
  // The catalog was not empty, so no defaults were added on top of the existing items.
  assert.equal(await Product.countDocuments(), 1);
  // The unique index now blocks a new active duplicate but not an inactive one.
  await assert.rejects(Product.create({ ...PANEL, name: 'П-77' }), (err: { code?: number }) => err.code === 11000);
  await Product.create({ ...PANEL, name: 'П-77', active: false });
  // The name is part of the key, so a differently named marka of the same dimensions is allowed.
  await Product.create({ ...PANEL, name: 'FACADE 77' });
});

test('a referenced newer copy is kept and the unused older one deleted', async () => {
  const { runBootstrap, Entry, Period } = await models();
  const [older, newer] = newIds(2);
  await insertDuplicates([older, newer]);
  await Entry.collection.insertOne(entry(newer, '2026-11-01', 3));
  await Period.collection.insertOne({ year: 2026, month: 11, locked: false, rawOpening: {}, productOpening: { [String(newer)]: 5 } });

  await Promise.all([runBootstrap(), runBootstrap()]);

  assert.deepEqual(await productStates([older, newer]), [[String(newer), true]]);
  assert.equal(await Entry.countDocuments({ item: newer }), 1);
});

test('references of duplicates are merged into the keeper', async () => {
  const { runBootstrap, Entry, Period } = await models();
  const [keeper, dupA, dupB] = newIds(3);
  await insertDuplicates([keeper, dupA, dupB]);
  await Entry.collection.insertMany([entry(keeper, '2026-11-01', 1), entry(dupA, '2026-11-02', 2), entry(dupB, '2026-11-03', 3)]);
  await Period.collection.insertOne({ year: 2026, month: 11, locked: false, rawOpening: {}, productOpening: { [String(dupA)]: 7 } });

  await Promise.all([runBootstrap(), runBootstrap()]);

  assert.deepEqual(await productStates([keeper, dupA, dupB]), [[String(keeper), true]]);
  const moved = await Entry.find({ item: keeper }).sort({ date: 1 }).lean();
  assert.deepEqual(moved.map((e) => e.qty), [1, 2, 3]);
  const period = await Period.findOne({ year: 2026, month: 11 }).lean();
  assert.deepEqual({ ...(period!.productOpening as unknown as Record<string, number>) }, { [String(keeper)]: 7 });
});

test('a duplicate whose entry collides with the keeper is deactivated, not deleted', async () => {
  const { runBootstrap, Entry } = await models();
  const [keeper, dup] = newIds(2);
  await insertDuplicates([keeper, dup]);
  // Same slot (date, shift, brigade, kind): moving it would violate the entry unique index.
  await Entry.collection.insertMany([entry(keeper, '2026-11-01', 1), entry(dup, '2026-11-01', 2), entry(dup, '2026-11-02', 4)]);

  await Promise.all([runBootstrap(), runBootstrap()]);

  assert.deepEqual(await productStates([keeper, dup]), [
    [String(keeper), true],
    [String(dup), false],
  ]);
  assert.deepEqual((await Entry.find({ item: dup }).lean()).map((e) => e.qty), [2]);
  assert.deepEqual((await Entry.find({ item: keeper }).sort({ date: 1 }).lean()).map((e) => e.qty), [1, 4]);
});
