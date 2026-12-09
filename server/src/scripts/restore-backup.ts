// Restores an encrypted backup (.bsb file from Telegram) into the database named by MONGODB_URI.
//   npm run restore -- path/to/basaltium-2026-12-09.bsb
// Needs BACKUP_PASSWORD (the one the backup was made with). A collection that already holds documents is left alone,
// so restoring into the live database cannot overwrite anything: point MONGODB_URI at an empty database.
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { parseDump, readBackup } from '../services/backup.js';

const path = process.argv[2];
const password = process.env.BACKUP_PASSWORD?.trim();
if (!path || !password) {
  console.error('Foydalanish: BACKUP_PASSWORD=... npm run restore -- <fayl.bsb>');
  process.exit(1);
}

const collections = parseDump(readBackup(readFileSync(path), password));
await connectDb(config.mongoUri);
const db = mongoose.connection.db;
if (!db) throw new Error('Baza ulanmagan');

for (const [name, docs] of collections) {
  const target = db.collection(name);
  if ((await target.estimatedDocumentCount()) > 0) {
    console.log(`${name}: bo'sh emas, o'tkazib yuborildi`);
    continue;
  }
  await target.insertMany(docs, { ordered: false });
  console.log(`${name}: ${docs.length} yozuv tiklandi`);
}
await disconnectDb();
