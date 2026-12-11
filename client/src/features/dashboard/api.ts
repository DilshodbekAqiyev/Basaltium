import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import type { DashboardDto, InsightsDto } from '@/lib/types';

export function useDashboard({ year, month }: YearMonth) {
  return useQuery({
    queryKey: ['dashboard', year, month],
    queryFn: ({ signal }) => api.get<DashboardDto>('/dashboard', { year, month }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
  });
}

/** Extra statistics for the directors; the server refuses roles that may not see money and stock. */
export function useInsights({ year, month }: YearMonth, enabled: boolean) {
  return useQuery({
    queryKey: ['dashboard', 'insights', year, month],
    queryFn: ({ signal }) => api.get<InsightsDto>('/dashboard/insights', { year, month }, signal),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: 5 * 60_000,
  });
}
