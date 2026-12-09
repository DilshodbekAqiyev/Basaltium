import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { StockSheetDto, WarehouseDayDto, WarehouseDayInput } from '@/lib/types';

/** Finished-goods stock of a day; the key sits under ['warehouse'] so the report-side invalidations refresh it too. */
export function useWarehouseStock(date: string) {
  return useQuery({
    queryKey: ['warehouse', 'stock', date],
    queryFn: ({ signal }) => api.get<StockSheetDto>('/warehouse/stock', { date }, signal),
  });
}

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
      void qc.invalidateQueries({ queryKey: ['warehouse', 'stock'] });
    },
  });
}
