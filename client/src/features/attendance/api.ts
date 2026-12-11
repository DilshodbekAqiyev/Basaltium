import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { AttendanceMarkInput, AttendancePayInput, AttendanceSheetDto, BrigadeNumber } from '@/lib/types';

export interface AttendanceFilter {
  year: number;
  month: number;
  brigade: BrigadeNumber;
}

const key = 'attendance';

export function useAttendance(filter: AttendanceFilter) {
  return useQuery({
    queryKey: [key, filter],
    queryFn: ({ signal }) => api.get<AttendanceSheetDto>('/attendance', { ...filter }, signal),
  });
}

/** Positions offered in the picker: the plant's standard ones plus every one ever typed in by hand. */
export function usePositions() {
  return useQuery({
    queryKey: [key, 'positions'],
    queryFn: ({ signal }) => api.get<string[]>('/attendance/positions', undefined, signal),
    staleTime: 60_000,
  });
}

function useRefresh() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: [key] });
}

export function useSaveMarks(brigade: BrigadeNumber) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (marks: AttendanceMarkInput[]) => api.put<{ updated: number }>('/attendance/marks', { brigade, marks }),
    onSuccess: refresh,
  });
}

/** Types in hourly rates and the month's overtime hours; only the superadmin and the production director may. */
export function useSavePay(filter: AttendanceFilter) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (rows: AttendancePayInput[]) => api.put<{ updated: number }>('/attendance/pay', { ...filter, rows }),
    onSuccess: refresh,
  });
}

export function useCreateWorker() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: { brigade: BrigadeNumber; fullName: string; position: string }) => api.post<{ id: string }>('/attendance/workers', input),
    onSuccess: refresh,
  });
}

export function useUpdateWorker() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { fullName?: string; position?: string; active?: boolean } }) =>
      api.put<{ id: string }>(`/attendance/workers/${id}`, patch),
    onSuccess: refresh,
  });
}
