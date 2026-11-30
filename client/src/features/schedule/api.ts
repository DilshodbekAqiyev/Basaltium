import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { currentShiftKey } from '@/hooks/useReference';
import type { GenerateScheduleInput, ScheduleAssignment, ScheduleDto } from '@/lib/types';

export function useSchedule({ year, month }: YearMonth) {
  return useQuery({
    queryKey: ['schedule', year, month],
    queryFn: ({ signal }) => api.get<ScheduleDto>('/schedule', { year, month }, signal),
  });
}

function useInvalidateSchedule() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['schedule'] });
    void qc.invalidateQueries({ queryKey: currentShiftKey });
    void qc.invalidateQueries({ queryKey: ['shift-report'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

export function useUpdateSchedule() {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: (assignments: ScheduleAssignment[]) => api.put<ScheduleDto>('/schedule', { assignments }),
    onSuccess: invalidate,
  });
}

export function useGenerateSchedule() {
  const invalidate = useInvalidateSchedule();
  return useMutation({
    mutationFn: (input: GenerateScheduleInput) => api.post<ScheduleDto>('/schedule/generate', input),
    onSuccess: invalidate,
  });
}
