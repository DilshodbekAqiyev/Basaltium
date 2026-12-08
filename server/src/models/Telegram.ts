import { Schema, model } from 'mongoose';

export const TELEGRAM_TOKEN_KINDS = ['user', 'worker', 'login'] as const;
export type TelegramTokenKind = (typeof TELEGRAM_TOKEN_KINDS)[number];

/**
 * A one-time code carried in a t.me/<bot>?start=... link. Only its SHA-256 is stored.
 * user:   links the Telegram chat of the person who opens it to the user `ref`.
 * worker: links the chat to the attendance worker `ref` (the brigadier hands the link to the worker).
 * login:  a browser waits for a Telegram chat of a linked user to confirm it; `userId` is set on confirmation.
 */
const tokenSchema = new Schema({
  hash: { type: String, required: true, unique: true },
  kind: { type: String, enum: TELEGRAM_TOKEN_KINDS, required: true },
  ref: { type: Schema.Types.ObjectId, default: null },
  userId: { type: Schema.Types.ObjectId, default: null },
  /** Login only: where the request came from (IP and device), shown to the person who must confirm it in Telegram. */
  info: { type: String, default: '' },
  expiresAt: { type: Date, required: true },
});
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** Marks a reminder as sent, so the same shift is never announced twice (the cron may run more than once). */
const reminderSchema = new Schema({
  key: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now, expires: 14 * 86_400 },
});

export const TelegramToken = model('TelegramToken', tokenSchema);
export const ReminderLog = model('ReminderLog', reminderSchema);
