import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, buildUrl } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import type { MonthReportDto, OpeningsInput, PeriodDto } from '@/lib/types';

export function useMonthReport({ year, month }: YearMonth) {
  return useQuery({
    queryKey: ['report', year, month],
    queryFn: ({ signal }) => api.get<MonthReportDto>(`/reports/${year}/${month}`, undefined, signal),
    placeholderData: keepPreviousData,
  });
}

export function exportUrl({ year, month }: YearMonth): string {
  return buildUrl(`/reports/${year}/${month}/export`);
}

export const periodKey = ({ year, month }: YearMonth) => ['period', year, month] as const;

export function usePeriod(ym: YearMonth) {
  return useQuery({
    queryKey: periodKey(ym),
    queryFn: ({ signal }) => api.get<PeriodDto>(`/periods/${ym.year}/${ym.month}`, undefined, signal),
  });
}

function invalidateMonthData(qc: ReturnType<typeof useQueryClient>, data: PeriodDto) {
  qc.setQueryData(periodKey(data), data);
  void qc.invalidateQueries({ queryKey: ['report'] });
  void qc.invalidateQueries({ queryKey: ['dashboard'] });
  void qc.invalidateQueries({ queryKey: ['shift-report'] });
  void qc.invalidateQueries({ queryKey: ['warehouse'] });
}

export function useLockPeriod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ year, month, locked }: YearMonth & { locked: boolean }) =>
      api.post<PeriodDto>(`/periods/${year}/${month}/lock`, { locked }),
    onSuccess: (data) => invalidateMonthData(qc, data),
  });
}

export function useSaveOpenings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ year, month, ...body }: YearMonth & OpeningsInput) =>
      api.put<PeriodDto>(`/periods/${year}/${month}/openings`, body),
    onSuccess: (data) => invalidateMonthData(qc, data),
  });
}
