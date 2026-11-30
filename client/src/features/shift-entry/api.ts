import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { BrigadeNumber, Shift, ShiftReportDto, ShiftReportInput, ShiftSummaryDto } from '@/lib/types';

export interface ShiftRef {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
}

export const shiftReportKey = (ref: ShiftRef) => ['shift-report', ref.date, ref.shift, ref.brigade] as const;

export function useShiftReport(ref: ShiftRef | null) {
  return useQuery({
    queryKey: ref ? shiftReportKey(ref) : ['shift-report', 'none'],
    queryFn: ({ signal }) =>
      api.get<ShiftReportDto>(
        '/shift-reports',
        { date: ref!.date, shift: ref!.shift, brigade: ref!.brigade },
        signal,
      ),
    enabled: ref !== null,
  });
}

export function useSaveShiftReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ShiftReportInput) => api.put<ShiftReportDto>('/shift-reports', input),
    onSuccess: (data) => {
      qc.setQueryData(shiftReportKey(data), data);
      void qc.invalidateQueries({ queryKey: ['shift-list'] });
      void qc.invalidateQueries({ queryKey: ['report'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['period'] });
    },
  });
}

export function useShiftList(year: number, month: number, brigade: BrigadeNumber | null) {
  return useQuery({
    queryKey: ['shift-list', year, month, brigade],
    queryFn: ({ signal }) =>
      api.get<ShiftSummaryDto[]>('/shift-reports/list', { year, month, brigade }, signal),
  });
}
