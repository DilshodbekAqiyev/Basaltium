import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AuditEntryDto } from '@/lib/types';

export const AUDIT_PAGE_SIZE = 100;

export function useAudit() {
  return useInfiniteQuery({
    queryKey: ['audit'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      api.get<AuditEntryDto[]>('/audit', { limit: AUDIT_PAGE_SIZE, before: pageParam }, signal),
    getNextPageParam: (last) => (last.length < AUDIT_PAGE_SIZE ? null : (last[last.length - 1]?.createdAt ?? null)),
  });
}
