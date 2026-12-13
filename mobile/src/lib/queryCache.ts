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

async function readText(file: () => File, webKey: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return window.localStorage.getItem(webKey);
    const f = file();
    return f.exists ? await f.text() : null;
  } catch {
    return null;
  }
}

function writeText(file: () => File, webKey: string, text: string): void {
  try {
    if (Platform.OS === 'web') window.localStorage.setItem(webKey, text);
    else file().write(text);
  } catch {
    // The copy is only a speed-up: when it cannot be written the app just waits for the server next time.
  }
}

function removeText(file: () => File, webKey: string): void {
  try {
    if (Platform.OS === 'web') window.localStorage.removeItem(webKey);
    else if (file().exists) file().delete();
  } catch {
    // Nothing to remove.
  }
}

const readRaw = () => readText(cacheFile, WEB_KEY);
const writeRaw = async (text: string) => writeText(cacheFile, WEB_KEY, text);

// The signed-in user (name, role, brigade: no secret; the session token stays in the secure store) is kept in a plain
// file of the app. The secure store write could fail without a word on some phones, and then every start waited for
// the far-away server before the first screen.
const USER_FILE_NAME = 'basaltium-me.json';
const USER_WEB_KEY = 'basaltium.me-user';

function userFile(): File {
  return new File(Paths.document, USER_FILE_NAME);
}

/** The saved signed-in user as JSON, or null when none was kept. */
export function readSavedUser(): Promise<string | null> {
  return readText(userFile, USER_WEB_KEY);
}

export function writeSavedUser(text: string): void {
  writeText(userFile, USER_WEB_KEY, text);
}

export function clearSavedUser(): void {
  removeText(userFile, USER_WEB_KEY);
}

/** Forgets the saved answers (signing out, or a different person signing in). */
export async function clearQueryCache(): Promise<void> {
  removeText(cacheFile, WEB_KEY);
}

/** Puts the saved answers back, but only for the person they were saved for. */
export async function restoreQueryCache(
  client: QueryClient,
  userId: string,
  stillSignedIn: () => boolean = () => true,
): Promise<void> {
  const raw = await readRaw();
  if (!raw) return;
  try {
    const saved = JSON.parse(raw) as SavedCache;
    // Read in the background: the person may have been signed out (401) while the copy was being read.
    if (!stillSignedIn()) return;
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
