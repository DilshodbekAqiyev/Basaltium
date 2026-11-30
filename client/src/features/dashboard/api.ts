import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import type { DashboardDto } from '@/lib/types';

export function useDashboard({ year, month }: YearMonth) {
  return useQuery({
    queryKey: ['dashboard', year, month],
    queryFn: ({ signal }) => api.get<DashboardDto>('/dashboard', { year, month }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
  });
}
