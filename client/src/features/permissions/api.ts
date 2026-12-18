import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { meKey } from '@/features/auth/api';
import { api } from '@/lib/api';
import type { Grants, PermissionGridDto, Role } from '@/lib/types';

const gridKey = ['permissions'] as const;

export function usePermissionGrid() {
  return useQuery({
    queryKey: gridKey,
    queryFn: ({ signal }) => api.get<PermissionGridDto>('/permissions', undefined, signal),
  });
}

/** Saving changes what people may do right now, so the signed-in user's own grants are fetched again too. */
function useGridMutation<TVars>(fn: (vars: TVars) => Promise<PermissionGridDto>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (grid) => {
      qc.setQueryData(gridKey, grid);
      void qc.invalidateQueries({ queryKey: meKey });
    },
  });
}

export const useSaveRolePermissions = () =>
  useGridMutation(({ role, grants }: { role: Role; grants: Grants }) => api.put<PermissionGridDto>(`/permissions/roles/${role}`, { grants }));

export const useResetRolePermissions = () => useGridMutation((role: Role) => api.delete<PermissionGridDto>(`/permissions/roles/${role}`));

/** `grants: null` = the person follows their role again. */
export const useSaveUserPermissions = () =>
  useGridMutation(({ id, grants }: { id: string; grants: Grants | null }) => api.put<PermissionGridDto>(`/permissions/users/${id}`, { grants }));
