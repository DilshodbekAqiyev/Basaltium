// Typed fetch wrapper: unwraps the `{ success, data }` envelope and throws ApiError otherwise.
import { hasMessage, translateKey, type MessageParams } from '@/i18n/store';

export const API_BASE = '/api';

export type ApiErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LOCKED'
  | 'INTERNAL'
  | 'NETWORK'
  | 'BAD_RESPONSE';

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

/** Subscribe to 401 responses (used to send the user back to /login). */
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/** Tell every subscriber the session is gone (also used by non-JSON requests such as file downloads). */
export function notifyUnauthorized(): void {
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
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      credentials: 'include',
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiError("Server bilan aloqa yo'q. Internetni tekshiring.", 0, 'NETWORK', undefined, 'err.network');
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.status === 401) {
    const failure = isEnvelope(payload) && !payload.success ? payload.error : null;
    // Login failures are 401 too, but must not trigger a global redirect.
    if (path !== '/auth/login') notifyUnauthorized();
    throw new ApiError(failure?.message ?? 'Tizimga kiring', 401, 'UNAUTHENTICATED', undefined, failure?.messageKey ?? 'err.signIn', failure?.params);
  }

  if (!isEnvelope(payload)) {
    throw new ApiError(`Kutilmagan server javobi (${response.status})`, response.status, 'BAD_RESPONSE', undefined, 'err.badResponse', {
      status: response.status,
    });
  }
  if (!payload.success) {
    const { message, code, details, messageKey, params } = payload.error;
    throw new ApiError(message, response.status, code, details, messageKey, params);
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
