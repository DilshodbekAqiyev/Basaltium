import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { BrigadeNumber, Shift } from '@/lib/types';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

/** One shift's produced packs waiting for (or carrying) the warehouse manager's decision (server services/shiftApproval.ts). */
export interface ApprovalDto {
  id: string;
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
  status: ApprovalStatus;
  /** The fingerprint of the figures shown; a decision must carry it so it cannot land on changed figures. */
  digest: string;
  lines: { product: string; name: string; packs: number }[];
  packs: number;
  tons: number;
  brigadiers: string[];
  decidedAt: string | null;
  decidedByName: string;
  note: string;
}

export interface ApprovalList {
  enabled: boolean;
  items: ApprovalDto[];
}

export const approvalsKey = ['shift-approvals'] as const;

export function useApprovals(status: ApprovalStatus | 'all') {
  return useQuery({
    queryKey: [...approvalsKey, status],
    queryFn: ({ signal }) => api.get<ApprovalList>('/shift-approvals', status === 'all' ? undefined : { status }, signal),
  });
}

export function useDecideApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; decision: 'approved' | 'rejected'; digest: string; note?: string }) =>
      api.put<ApprovalDto>(`/shift-approvals/${input.id}`, { decision: input.decision, digest: input.digest, note: input.note ?? '' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: approvalsKey });
      // An approved shift joins the stock and the monthly report.
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['report'] });
      void qc.invalidateQueries({ queryKey: ['stock'] });
    },
  });
}
