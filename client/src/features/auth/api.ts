import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiError, api } from '@/lib/api';
import type { UserDto } from '@/lib/types';

export const meKey = ['auth', 'me'] as const;

export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async ({ signal }) => {
      try {
        const { user } = await api.get<{ user: UserDto }>('/auth/me', undefined, signal);
        return user;
      } catch (error) {
        if (error instanceof ApiError && error.isUnauthenticated) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * Drops every cached answer of the previous session but keeps the signed-in user's own query: `clear()` would cut it
 * from the screen that watches it (the sign-in gate), which then never sees the next user and stays where it is.
 */
export function forgetSession(qc: QueryClient): void {
  qc.removeQueries({ predicate: (query) => query.queryKey[0] !== meKey[0] });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { username: string; password: string }) =>
      api.post<{ user: UserDto }>('/auth/login', input),
    onSuccess: ({ user }) => {
      forgetSession(qc);
      qc.setQueryData(meKey, user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Record<string, never>>('/auth/logout'),
    onSettled: () => {
      forgetSession(qc);
      qc.setQueryData(meKey, null);
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      api.put<Record<string, never>>('/auth/password', input),
  });
}
