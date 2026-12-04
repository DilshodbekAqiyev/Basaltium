import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ReceiptDto, ReceiptInput, ReceiptListDto } from '@/lib/types';

export interface ReceiptFilter {
  from: string;
  to: string;
  item?: string;
  supplier?: string;
}

export function useReceipts(filter: ReceiptFilter) {
  return useQuery({
    queryKey: ['receipts', filter],
    queryFn: ({ signal }) => api.get<ReceiptListDto>('/receipts', { ...filter }, signal),
  });
}

/** A receipt changes the day's intake, so every figure built from it is refreshed. */
function useRefreshAfterWrite() {
  const qc = useQueryClient();
  return () => {
    for (const key of ['receipts', 'warehouse', 'report', 'period', 'dashboard']) void qc.invalidateQueries({ queryKey: [key] });
  };
}

export function useCreateReceipt() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: (input: ReceiptInput) => api.post<ReceiptDto>('/receipts', input),
    onSuccess: refresh,
  });
}

export function useUpdateReceipt() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReceiptInput }) => api.put<ReceiptDto>(`/receipts/${id}`, input),
    onSuccess: refresh,
  });
}

export function useDeleteReceipt() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ id: string }>(`/receipts/${id}`),
    onSuccess: refresh,
  });
}
