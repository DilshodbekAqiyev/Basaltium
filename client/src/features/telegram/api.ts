import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, errorMessage } from '@/lib/api';
import { meKey } from '@/features/auth/api';
import type { BrigadeNumber, UserDto } from '@/lib/types';

export interface TelegramStatus {
  enabled: boolean;
  username: string | null;
  linked: boolean;
  /** Superadmin only: where Telegram currently posts updates (null = not connected yet). */
  webhook: string | null;
}

export interface NotifyResult {
  total: number;
  linked: number;
  sent: number;
  failed: number;
}

const statusKey = ['telegram', 'status'] as const;

export function useTelegramStatus() {
  return useQuery({
    queryKey: statusKey,
    queryFn: ({ signal }) => api.get<TelegramStatus>('/telegram/status', undefined, signal),
    staleTime: 30_000,
  });
}

/** A fresh link that joins the signed-in user's Telegram chat to the account. */
export function useTelegramLink() {
  return useMutation({ mutationFn: () => api.post<{ url: string }>('/telegram/link') });
}

export function useTelegramUnlink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<Record<string, never>>('/telegram/link'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: statusKey }),
  });
}

export function useRegisterWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ url: string }>('/telegram/webhook/register'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: statusKey }),
  });
}

export interface BotCheck {
  id: 'token' | 'webhook' | 'message' | 'cron';
  title: string;
  ok: boolean;
  detail: string;
}

export interface BotTestResult {
  ok: boolean;
  checks: BotCheck[];
}

/** Superadmin: checks the bot end to end and sends a test message to the own Telegram. */
export function useTestBot() {
  return useMutation({ mutationFn: () => api.post<BotTestResult>('/telegram/test') });
}

export function useWorkerInvite() {
  return useMutation({ mutationFn: (workerId: string) => api.post<{ url: string }>(`/telegram/workers/${workerId}/link`) });
}

export function useWorkerUnlink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workerId: string) => api.delete<Record<string, never>>(`/telegram/workers/${workerId}/link`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['attendance'] }),
  });
}

export function useNotifyWorkers(brigade: BrigadeNumber) {
  return useMutation({ mutationFn: (text: string) => api.post<NotifyResult>('/telegram/notify', { brigade, text }) });
}

export function useTelegramLoginEnabled() {
  return useQuery({
    queryKey: ['telegram', 'login-config'],
    queryFn: ({ signal }) => api.get<{ enabled: boolean }>('/auth/telegram/config', undefined, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

const POLL_INTERVAL_MS = 2_000;
const LOGIN_WAIT_MS = 5 * 60_000;

type LoginPoll = { status: 'pending' | 'expired' } | { status: 'done'; user: UserDto };

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

/**
 * Sign in with a linked Telegram: ask the server for a login link, show it, and poll until the person has confirmed
 * in the bot. `onDone` runs once the session cookie is set.
 */
export function useTelegramLogin(onDone: () => void) {
  const qc = useQueryClient();
  const [url, setUrl] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const cancel = () => {
    controller.current?.abort();
    setWaiting(false);
    setUrl(null);
  };

  const start = async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setError(null);
    setWaiting(true);
    try {
      const login = await api.post<{ token: string; url: string }>('/auth/telegram/start');
      setUrl(login.url);
      window.open(login.url, '_blank', 'noopener');
      const deadline = Date.now() + LOGIN_WAIT_MS;
      while (!current.signal.aborted && Date.now() < deadline) {
        await sleep(POLL_INTERVAL_MS, current.signal);
        if (current.signal.aborted) return;
        const poll = await api.get<LoginPoll>('/auth/telegram/poll', { token: login.token }, current.signal);
        if (poll.status === 'done') {
          qc.clear();
          qc.setQueryData(meKey, poll.user);
          onDone();
          return;
        }
        if (poll.status === 'expired') break;
      }
      if (!current.signal.aborted) setError("Vaqt tugadi. Telegram'da tasdiqlamadingiz. Qayta urinib ko'ring.");
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError') && !current.signal.aborted) {
        setError(cause instanceof ApiError ? cause.message : errorMessage(cause));
      }
    } finally {
      if (controller.current === current) {
        setWaiting(false);
        setUrl(null);
      }
    }
  };

  return { start, cancel, waiting, url, error };
}
