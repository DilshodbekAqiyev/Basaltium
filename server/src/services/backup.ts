// Daily database backup: every collection as extended-JSON lines, gzipped, then encrypted with a password (the dump holds
// password hashes and personal data) and sent to the superadmin's Telegram chat as a file.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { ReminderLog, TelegramToken } from '../models/Telegram.js';
import { User } from '../models/User.js';
import { sendDocument, sendMessage } from './telegram.js';

const { EJSON } = mongoose.mongo.BSON;

const MAGIC = Buffer.from('BSLT1');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
/** Telegram bots may upload files up to 50 MB; stay a little under. */
const MAX_FILE_BYTES = 49 * 1024 * 1024;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;

/** Short-lived collections (login codes, reminder markers) are not worth keeping. */
const skipped = (): Set<string> => new Set([TelegramToken.collection.name, ReminderLog.collection.name]);

const deriveKey = (password: string, salt: Buffer): Buffer => scryptSync(password, salt, KEY_BYTES);

export function encryptBackup(plain: Buffer, password: string): Buffer {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

/** Throws when the file is not a backup of this app or the password is wrong. */
export function decryptBackup(file: Buffer, password: string): Buffer {
  if (file.length < HEADER_BYTES || !file.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Bu zaxira fayli emas');
  let offset = MAGIC.length;
  const salt = file.subarray(offset, (offset += SALT_BYTES));
  const iv = file.subarray(offset, (offset += IV_BYTES));
  const tag = file.subarray(offset, (offset += TAG_BYTES));
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(file.subarray(offset)), decipher.final()]);
  } catch {
    throw new Error("Parol noto'g'ri yoki fayl buzilgan");
  }
}

/** One JSON line per document: `{"c": "<collection>", "d": <extended JSON document>}`. */
export async function dumpDatabase(): Promise<{ lines: Buffer; collections: number; documents: number }> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Baza ulanmagan');
  const skip = skipped();
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.') && !skip.has(n));
  const rows: string[] = [];
  for (const name of names.sort()) {
    for await (const doc of db.collection(name).find({})) rows.push(JSON.stringify({ c: name, d: EJSON.serialize(doc) }));
  }
  return { lines: Buffer.from(rows.join('\n'), 'utf8'), collections: names.length, documents: rows.length };
}

/** Inverse of {@link dumpDatabase}; returns the documents grouped by collection. */
export function parseDump(lines: Buffer): Map<string, Record<string, unknown>[]> {
  const byCollection = new Map<string, Record<string, unknown>[]>();
  for (const line of lines.toString('utf8').split('\n')) {
    if (!line) continue;
    const { c, d } = JSON.parse(line) as { c: string; d: Record<string, unknown> };
    const list = byCollection.get(c) ?? [];
    list.push(EJSON.deserialize(d));
    byCollection.set(c, list);
  }
  return byCollection;
}

export type BackupResult = { sent: number; bytes: number; collections: number; documents: number } | { skipped: string };

/** Builds today's backup and sends it to every linked superadmin. */
export async function runBackup(now = new Date()): Promise<BackupResult> {
  const password = config.backupPassword;
  if (!password) return { skipped: 'BACKUP_PASSWORD sozlanmagan' };
  const admins = await User.find({ role: 'superadmin', active: true, telegramChatId: { $type: 'string' } }).select('telegramChatId').lean();
  if (admins.length === 0) return { skipped: 'Telegram ulangan superadmin yoq' };

  const { lines, collections, documents } = await dumpDatabase();
  const file = encryptBackup(gzipSync(lines), password);
  const day = now.toISOString().slice(0, 10);
  let sent = 0;
  for (const admin of admins) {
    const chat = admin.telegramChatId as string;
    if (file.length > MAX_FILE_BYTES) {
      await sendMessage(chat, `⚠️ Zaxira nusxa Telegram limitidan katta (${Math.round(file.length / 1024 / 1024)} MB). Atlas'ning o'z zaxirasiga o'ting.`);
      continue;
    }
    const caption = `🗄 Zaxira nusxa ${day}: ${collections} kolleksiya, ${documents} yozuv. Shifrlangan; paroli BACKUP_PASSWORD.`;
    if (await sendDocument(chat, `basaltium-${day}.bsb`, file, caption)) sent += 1;
  }
  return { sent, bytes: file.length, collections, documents };
}

/** For the restore script: the dump text back from an encrypted backup file. */
export const readBackup = (file: Buffer, password: string): Buffer => gunzipSync(decryptBackup(file, password));
