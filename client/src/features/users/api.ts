import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { UserCreateInput, UserDto, UserPatchInput } from '@/lib/types';

const usersKey = ['users'] as const;

export function useUsers() {
  return useQuery({
    queryKey: usersKey,
    queryFn: ({ signal }) => api.get<UserDto[]>('/users', undefined, signal),
  });
}

function useUsersMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => void qc.invalidateQueries({ queryKey: usersKey }),
  });
}

export const useCreateUser = () => useUsersMutation((input: UserCreateInput) => api.post<UserDto>('/users', input));

export const useUpdateUser = () =>
  useUsersMutation(({ id, patch }: { id: string; patch: UserPatchInput }) => api.patch<UserDto>(`/users/${id}`, patch));

export const useDeleteUser = () =>
  useUsersMutation((id: string) => api.delete<Record<string, never>>(`/users/${id}`));
