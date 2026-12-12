// Keeps the last answers of the server on the phone, so after a restart every screen opens with the previous figures at
// once and the fresh ones replace them when they arrive (the server is far away: a screen used to start on a spinner).
import { dehydrate, hydrate, type DehydratedState, type QueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const WEB_KEY = 'basaltium.query-cache';
const FILE_NAME = 'basaltium-query-cache.json';
const WRITE_DELAY_MS = 3000;
/** A copy this large would slow the next start more than it saves. */
const MAX_BYTES = 3_000_000;
/** Queries that stay in memory (and so in the copy) a day after their screen closed; the library default is 5 minutes. */
export const CACHE_KEEP_MS = 24 * 60 * 60 * 1000;

interface SavedCache {
  userId: string;
  state: DehydratedState;
}

function cacheFile(): File {
  return new File(Paths.cache, FILE_NAME);
}

async function readRaw(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return window.localStorage.getItem(WEB_KEY);
    const file = cacheFile();
    return file.exists ? await file.text() : null;
  } catch {
    return null;
  }
}

async function writeRaw(text: string): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.setItem(WEB_KEY, text);
    else await cacheFile().write(text);
  } catch {
    // The copy is only a speed-up: when it cannot be written the app just starts on a spinner next time.
  }
}

/** Forgets the saved answers (signing out, or a different person signing in). */
export async function clearQueryCache(): Promise<void> {
  try {
    if (Platform.OS === 'web') window.localStorage.removeItem(WEB_KEY);
    else if (cacheFile().exists) cacheFile().delete();
  } catch {
    // Nothing to remove.
  }
}

/** Puts the saved answers back, but only for the person they were saved for. */
export async function restoreQueryCache(client: QueryClient, userId: string): Promise<void> {
  const raw = await readRaw();
  if (!raw) return;
  try {
    const saved = JSON.parse(raw) as SavedCache;
    if (saved.userId === userId) hydrate(client, saved.state);
    else await clearQueryCache();
  } catch {
    await clearQueryCache();
  }
}

/** Saves the answers a few seconds after the last change; `currentUserId` says whose they are (null: nobody, so nothing is kept). */
export function persistQueryCache(client: QueryClient, currentUserId: () => string | null): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const userId = currentUserId();
      if (!userId) return;
      const state = dehydrate(client, {
        // The signed-in user is kept apart (see _layout); only finished answers are worth keeping.
        shouldDehydrateQuery: (query) => query.state.status === 'success' && query.queryKey[0] !== 'auth',
      });
      const text = JSON.stringify({ userId, state } satisfies SavedCache);
      if (text.length <= MAX_BYTES) void writeRaw(text);
    }, WRITE_DELAY_MS);
  });
}
