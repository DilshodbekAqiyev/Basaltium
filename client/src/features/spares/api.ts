import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { SpareItemInput, SpareMonthDto, SpareMoveInput } from '@/lib/types';

const KEY = 'spares';

export function useSpares(year: number, month: number) {
  return useQuery({
    queryKey: [KEY, year, month],
    queryFn: ({ signal }) => api.get<SpareMonthDto>('/spares', { year, month }, signal),
  });
}

/** The internal warehouse stands apart from reports and sales: a change refreshes only its own views. */
function useRefresh() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: [KEY] });
}

export function useCreateSpareItem() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: SpareItemInput) => api.post<{ id: string }>('/spares/items', input),
    onSuccess: refresh,
  });
}

export function useUpdateSpareItem() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SpareItemInput }) => api.put<{ id: string }>(`/spares/items/${id}`, input),
    onSuccess: refresh,
  });
}

export function useCreateSpareMove() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: SpareMoveInput) => api.post<{ id: string }>('/spares/moves', input),
    onSuccess: refresh,
  });
}

export function useUpdateSpareMove() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SpareMoveInput }) => api.put<{ id: string }>(`/spares/moves/${id}`, input),
    onSuccess: refresh,
  });
}

export function useDeleteSpareMove() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => api.delete<Record<string, never>>(`/spares/moves/${id}`),
    onSuccess: refresh,
  });
}
