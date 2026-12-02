import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, buildUrl, isEnvelope, notifyUnauthorized } from '@/lib/api';
import { MONTH_NAMES, type YearMonth } from '@/lib/dates';
import type { MonthReportDto, OpeningsInput, PeriodDto } from '@/lib/types';

export function useMonthReport({ year, month }: YearMonth) {
  return useQuery({
    queryKey: ['report', year, month],
    queryFn: ({ signal }) => api.get<MonthReportDto>(`/reports/${year}/${month}`, undefined, signal),
    placeholderData: keepPreviousData,
  });
}

export function exportFileName({ year, month }: YearMonth): string {
  return `Hisobot_${MONTH_NAMES[month - 1]}_${year}.xlsx`;
}

async function exportErrorMessage(response: Response): Promise<string> {
  const fallback = `Faylni yuklab bo'lmadi (${response.status})`;
  try {
    const payload: unknown = await response.json();
    return isEnvelope(payload) && !payload.success ? payload.error.message : fallback;
  } catch {
    return fallback;
  }
}

/** Fetches the month's .xlsx with the session cookie and saves it; 401 ends the session like any API call. */
export async function downloadMonthExport(ym: YearMonth, textsBrigade?: number): Promise<void> {
  let response: Response;
  try {
    response = await fetch(buildUrl(`/reports/${ym.year}/${ym.month}/export${textsBrigade ? `?brigade=${textsBrigade}` : ''}`), { credentials: 'include' });
  } catch {
    throw new ApiError("Server bilan aloqa yo'q. Internetni tekshiring.", 0, 'NETWORK');
  }
  if (response.status === 401) {
    notifyUnauthorized();
    throw new ApiError('Tizimga kiring', 401, 'UNAUTHENTICATED');
  }
  if (!response.ok) throw new ApiError(await exportErrorMessage(response), response.status, 'EXPORT');

  const url = URL.createObjectURL(await response.blob());
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(ym);
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    // Revoke after the click has been dispatched; the download keeps its own reference.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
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
