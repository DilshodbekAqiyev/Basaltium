// Phone push notifications through Expo's push service. A phone only receives them once the app build carries the
// Firebase (FCM) credentials; until then Expo answers with an error for the token and the notice stays in-app and in Telegram.
import { PushToken } from '../models/PushToken.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const REQUEST_TIMEOUT_MS = 5_000;
/** Expo accepts at most 100 messages per request. */
const BATCH = 100;
const TOKEN_PATTERN = /^Expo(nent)?PushToken\[[\w-]+\]$/;

export const isExpoPushToken = (value: string): boolean => TOKEN_PATTERN.test(value);

interface ExpoTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** Remembers the phone's token for the user; a token seen on another account moves to this one. */
export async function savePushToken(userId: string, token: string): Promise<void> {
  await PushToken.updateOne({ token }, { $set: { user: userId, updatedAt: new Date() } }, { upsert: true });
}

export async function removePushToken(userId: string, token: string): Promise<void> {
  await PushToken.deleteOne({ token, user: userId });
}

/** Sends one notice to every phone of the given users. A dead token (app uninstalled) is forgotten. Never throws. */
export async function pushToUsers(userIds: readonly string[], title: string, body: string): Promise<number> {
  if (userIds.length === 0) return 0;
  try {
    const rows = await PushToken.find({ user: { $in: [...userIds] } }).select('token').lean();
    const tokens = rows.map((r) => r.token);
    let sent = 0;
    for (let i = 0; i < tokens.length; i += BATCH) {
      const batch = tokens.slice(i, i + BATCH);
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(batch.map((to) => ({ to, title, body, sound: 'default', priority: 'high', channelId: 'alerts' }))),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const tickets = ((await res.json()) as { data?: ExpoTicket[] }).data ?? [];
      const dead = batch.filter((_, index) => tickets[index]?.details?.error === 'DeviceNotRegistered');
      sent += tickets.filter((t) => t.status === 'ok').length;
      if (dead.length > 0) await PushToken.deleteMany({ token: { $in: dead } });
    }
    return sent;
  } catch (error) {
    process.stderr.write(`[push] ${error instanceof Error ? error.message : String(error)}\n`);
    return 0;
  }
}
