import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import type { SaleDto, SaleInput, SaleListDto, SaleMetaDto } from '@/lib/types';

export function useSales(year: number, month: number) {
  return useQuery({
    queryKey: ['sales', 'list', year, month],
    queryFn: ({ signal }) => api.get<SaleListDto>('/sales', { year, month }, signal),
  });
}

/** Sellable grades and the values remembered from earlier nakladnoys (buyers, vehicles, drivers ...). */
export function useSaleMeta() {
  return useQuery({
    queryKey: ['sales', 'meta'],
    queryFn: ({ signal }) => api.get<SaleMetaDto>('/sales/meta', undefined, signal),
  });
}

/** A sale changes the day's finished-goods sales, so the stock and every report built from it are refreshed. */
function useRefreshAfterWrite() {
  const qc = useQueryClient();
  return () => {
    for (const key of ['sales', 'warehouse', 'report', 'period', 'dashboard']) void qc.invalidateQueries({ queryKey: [key] });
  };
}

export function useCreateSale() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: (input: SaleInput) => api.post<SaleDto>('/sales', input),
    onSuccess: refresh,
  });
}

export function useUpdateSale() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SaleInput }) => api.put<SaleDto>(`/sales/${id}`, input),
    onSuccess: refresh,
  });
}

export function useCancelSale() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: (id: string) => api.post<SaleDto>(`/sales/${id}/cancel`),
    onSuccess: refresh,
  });
}

/** Permanent delete: superadmin only (the server refuses everyone else). */
export function useDeleteSale() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ id: string }>(`/sales/${id}`),
    onSuccess: refresh,
  });
}

/** Downloads the nakladnoy as an .xlsx (two copies on one A4 sheet). */
export function downloadNakladnoy(sale: Pick<SaleDto, 'id' | 'number'>): Promise<void> {
  return downloadFile(`/sales/${sale.id}/export`, `Накладной_${sale.number.replace('/', '-')}.xlsx`);
}

/** Downloads the nakladnoy as a PDF (two copies on one A4 page). */
export function downloadNakladnoyPdf(sale: Pick<SaleDto, 'id' | 'number'>): Promise<void> {
  return downloadFile(`/sales/${sale.id}/pdf`, `Накладной_${sale.number.replace('/', '-')}.pdf`);
}

/** The server sends the nakladnoy PDF to the signed-in user's own Telegram. */
export function useSendNakladnoyTelegram() {
  return useMutation({
    mutationFn: (id: string) => api.post<{ sent: boolean }>(`/sales/${id}/telegram`),
  });
}
