// Typed fetch wrapper for the phone: same surface as the web client's lib/api.ts (the shared feature hooks import it),
// but the session travels as `Authorization: Bearer` (kept in the OS secure store) instead of a browser cookie.
import Constants from 'expo-constants';
import { hasMessage, translateKey, type MessageParams } from '@/i18n/store';
import { getItem, removeItem, setItem } from './storage';

const DEFAULT_API = 'https://basaltium.vercel.app/api';
const configured = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
const requested = (process.env.EXPO_PUBLIC_API_URL ?? configured ?? DEFAULT_API).replace(/\/+$/, '');
// A built app talks only over HTTPS: a plain http address (a mistake in a setting) falls back to the real server.
export const API_BASE: string = __DEV__ || requested.startsWith('https://') ? requested : DEFAULT_API;

const REQUEST_TIMEOUT_MS = 20_000;
const TOKEN_KEY = 'basaltium.token';
let sessionToken: string | null = null;

/** Fire-and-forget request to a route that needs no sign-in: wakes a sleeping server instance and opens the connection early. */
export function warmUpServer(): void {
  fetch(`${API_BASE}/health`, { headers: { 'x-client': 'mobile' } }).catch(() => undefined);
}

/** Reads the saved session once at start-up; every request after it uses the in-memory copy. */
export async function loadToken(): Promise<string | null> {
  sessionToken = await getItem(TOKEN_KEY);
  return sessionToken;
}

async function saveToken(token: string | null): Promise<void> {
  sessionToken = token;
  if (token) await setItem(TOKEN_KEY, token);
  else await removeItem(TOKEN_KEY);
}

export function authHeaders(): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}`, 'x-client': 'mobile' } : { 'x-client': 'mobile' };
}

export type ApiErrorCode = 'VALIDATION' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'LOCKED' | 'INTERNAL' | 'NETWORK' | 'BAD_RESPONSE';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | (string & {});
  readonly details: unknown;
  /** Translation key of the message (the server names it); `message` is the Uzbek fallback when it is unknown. */
  readonly messageKey: string | undefined;
  readonly params: MessageParams | undefined;

  constructor(message: string, status: number, code: string, details?: unknown, messageKey?: string, params?: MessageParams) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.messageKey = messageKey;
    this.params = params;
  }

  get isUnauthenticated(): boolean {
    return this.status === 401 || this.code === 'UNAUTHENTICATED';
  }
}

type Envelope<T> =
  | { success: true; data: T }
  | { success: false; error: { message: string; code: string; details?: unknown; messageKey?: string; params?: MessageParams } };

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/** Subscribe to 401 responses (used to send the user back to the sign-in screen). */
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/** Tell every subscriber the session is gone (also used by file downloads). */
export function notifyUnauthorized(): void {
  void saveToken(null);
  unauthorizedListeners.forEach((listener) => listener());
}

export function isEnvelope(value: unknown): value is Envelope<unknown> {
  return typeof value === 'object' && value !== null && 'success' in value;
}

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export function buildUrl(path: string, params?: QueryParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  }
  const qs = search.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ''}`;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  params?: QueryParams;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, params, signal } = options;
  let response: Response;
  // A stalled connection must end in an error with a retry button, not in a spinner that never stops.
  const timeout = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeout.abort();
  }, REQUEST_TIMEOUT_MS);
  signal?.addEventListener('abort', () => timeout.abort(), { once: true });
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...authHeaders() },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: timeout.signal,
    });
  } catch (cause) {
    if (!timedOut && cause instanceof Error && cause.name === 'AbortError') throw cause;
    throw new ApiError("Server bilan aloqa yo'q. Internetni tekshiring.", 0, 'NETWORK', undefined, 'err.network');
  } finally {
    clearTimeout(timer);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.status === 401) {
    const failure = isEnvelope(payload) && !payload.success ? payload.error : null;
    // Login failures are 401 too, but must not trigger a global sign-out.
    if (path !== '/auth/login') notifyUnauthorized();
    throw new ApiError(failure?.message ?? 'Tizimga kiring', 401, 'UNAUTHENTICATED', undefined, failure?.messageKey ?? 'err.signIn', failure?.params);
  }

  if (!isEnvelope(payload)) {
    throw new ApiError(`Kutilmagan server javobi (${response.status})`, response.status, 'BAD_RESPONSE', undefined, 'err.badResponse', {
      status: response.status,
    });
  }
  if (!payload.success) {
    const { message, code, details, messageKey, params: errorParams } = payload.error;
    throw new ApiError(message, response.status, code, details, messageKey, errorParams);
  }

  // The sign-in answers with the session token for this phone; signing out forgets it.
  if (path === '/auth/login' || path === '/auth/biometric/login') {
    const token = (payload.data as { token?: unknown } | null)?.token;
    if (typeof token === 'string') await saveToken(token);
  } else if (path === '/auth/logout') {
    await saveToken(null);
  }
  return payload.data as T;
}

export const api = {
  get: <T>(path: string, params?: QueryParams, signal?: AbortSignal) => request<T>(path, { params, signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body ?? {} }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

/** The text to show for a failure, in the current language when the server named a translation key for it. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.messageKey && hasMessage(error.messageKey) ? translateKey(error.messageKey, error.params) : error.message;
  }
  if (error instanceof Error) return error.message;
  return translateKey('err.unknown');
}
