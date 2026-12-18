// Shift reports saved while the phone has no connection. They wait on the phone (one per shift and brigade, the latest
// wins) and are sent when the connection is back. The server decides on arrival: a report it refuses is dropped and
// reported, never retried forever.
import type { QueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { shiftReportKey } from '@/features/shift-entry/api';
import { translateKey } from '@/i18n/store';
import { api, ApiError, errorMessage } from './api';
import { toast } from './toast';
import type { ShiftReportDto, ShiftReportInput } from './types';

const WEB_KEY = 'basaltium.offline-reports';
const FILE_NAME = 'basaltium-offline-reports.json';

interface QueuedReport {
  userId: string;
  input: ShiftReportInput;
  savedAt: string;
}

let entries: QueuedReport[] = [];
let loaded = false;
let flushing = false;
const listeners = new Set<() => void>();

const keyOf = (input: Pick<ShiftReportInput, 'date' | 'shift' | 'brigade'>): string => `${input.date}|${input.shift}|${input.brigade}`;
const file = (): File => new File(Paths.document, FILE_NAME);

async function persist(): Promise<void> {
  const text = JSON.stringify(entries);
  try {
    if (Platform.OS === 'web') window.localStorage.setItem(WEB_KEY, text);
    else await file().write(text);
  } catch {
    // The queue then lasts until the app is closed.
  }
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

/** Reads the saved queue once per run. */
export async function loadOfflineQueue(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = Platform.OS === 'web' ? window.localStorage.getItem(WEB_KEY) : file().exists ? await file().text() : null;
    if (raw) entries = [...(JSON.parse(raw) as QueuedReport[]), ...entries];
  } catch {
    // An unreadable copy is dropped.
  }
  emit();
}

/** Puts a report in the queue; a newer report of the same shift and brigade replaces the older figures it covers. */
export async function enqueueReport(userId: string, input: ShiftReportInput): Promise<void> {
  await loadOfflineQueue();
  const key = keyOf(input);
  const older = entries.find((e) => e.userId === userId && keyOf(e.input) === key);
  const merged: ShiftReportInput = older
    ? { ...input, raw_use: { ...older.input.raw_use, ...input.raw_use }, product_out: { ...older.input.product_out, ...input.product_out } }
    : input;
  entries = [...entries.filter((e) => !(e.userId === userId && keyOf(e.input) === key)), { userId, input: merged, savedAt: new Date().toISOString() }];
  emit();
  await persist();
}

export function pendingCount(userId: string): number {
  return entries.filter((e) => e.userId === userId).length;
}

/** How many reports of this user wait on the phone (re-renders when it changes). */
export function usePendingReports(userId: string): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pendingCount(userId),
  );
}

/** Sends the user's waiting reports; stops at the first lost connection or sign-out and keeps what is left. */
export async function flushOfflineQueue(client: QueryClient, userId: string): Promise<void> {
  await loadOfflineQueue();
  if (flushing || pendingCount(userId) === 0) return;
  flushing = true;
  let sent = 0;
  try {
    for (const entry of entries.filter((e) => e.userId === userId)) {
      try {
        const data = await api.put<ShiftReportDto>('/shift-reports', entry.input);
        client.setQueryData(shiftReportKey(data), data);
        sent += 1;
      } catch (error) {
        if (error instanceof ApiError && (error.code === 'NETWORK' || error.isUnauthenticated)) break;
        toast.error(translateKey('offline.failed', { date: entry.input.date, reason: errorMessage(error) }));
      }
      entries = entries.filter((e) => e !== entry);
      emit();
      await persist();
    }
  } finally {
    flushing = false;
  }
  if (sent > 0) {
    toast.success(translateKey('offline.sent'));
    for (const key of ['shift-list', 'report', 'dashboard', 'period']) void client.invalidateQueries({ queryKey: [key] });
  }
}
