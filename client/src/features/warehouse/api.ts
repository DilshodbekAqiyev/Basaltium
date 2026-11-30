import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { WarehouseDayDto, WarehouseDayInput } from '@/lib/types';

export function useWarehouseDay(date: string) {
  return useQuery({
    queryKey: ['warehouse', date],
    queryFn: ({ signal }) => api.get<WarehouseDayDto>('/warehouse', { date }, signal),
  });
}

export function useSaveWarehouseDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: WarehouseDayInput) => api.put<WarehouseDayDto>('/warehouse', input),
    onSuccess: (data) => {
      qc.setQueryData(['warehouse', data.date], data);
      void qc.invalidateQueries({ queryKey: ['report'] });
      void qc.invalidateQueries({ queryKey: ['period'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
