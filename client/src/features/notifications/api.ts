import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { NotificationsDto } from '@/lib/types';

export const notificationsKey = ['notifications'] as const;

/** How often an open app asks whether something changed: a new notice shows up within this time. */
export const NOTIFICATIONS_REFETCH_MS = 30_000;

/** The administrator's notices, newest first, with the number still unread. Only administrators have any: pass `enabled`. */
export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: ({ signal }) => api.get<NotificationsDto>('/notifications', undefined, signal),
    enabled,
    refetchInterval: NOTIFICATIONS_REFETCH_MS,
  });
}

/** Marks the given notices read, or every unread one when no ids are given. */
export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => api.post<{ marked: number }>('/notifications/read', ids ? { ids } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationsKey }),
  });
}
