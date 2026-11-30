// Shared, rarely-changing reference data used across many pages.
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { BrigadeNumber, BrigadeSettings, CatalogDto, CurrentShiftDto, SettingsDto } from '@/lib/types';

export const settingsKey = ['settings'] as const;
export const catalogKey = ['catalog'] as const;
export const currentShiftKey = ['shift', 'current'] as const;

export function useSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: ({ signal }) => api.get<SettingsDto>('/settings', undefined, signal),
    staleTime: 10 * 60_000,
  });
}

export function useCatalog() {
  return useQuery({
    queryKey: catalogKey,
    queryFn: ({ signal }) => api.get<CatalogDto>('/catalog', undefined, signal),
    staleTime: 5 * 60_000,
  });
}

export function useCurrentShift() {
  return useQuery({
    queryKey: currentShiftKey,
    queryFn: ({ signal }) => api.get<CurrentShiftDto>('/shift/current', undefined, signal),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

const FALLBACK_CODES: Record<BrigadeNumber, string> = { 1: '1', 2: '2', 3: '3', 4: '4' };

export interface BrigadeInfo {
  number: BrigadeNumber;
  name: string;
  code: string;
  brigadierName: string;
}

/** Brigade display info with sensible fallbacks while settings load. */
export function useBrigades(): { brigades: BrigadeInfo[]; byNumber: (n: BrigadeNumber) => BrigadeInfo } {
  const { data } = useSettings();
  const list: BrigadeInfo[] = ([1, 2, 3, 4] as const).map((n) => {
    const found: BrigadeSettings | undefined = data?.brigades.find((b) => b.number === n);
    return {
      number: n,
      name: found?.name || `${n}-brigada`,
      code: found?.code || FALLBACK_CODES[n],
      brigadierName: found?.brigadierName ?? '',
    };
  });
  return { brigades: list, byNumber: (n) => list[n - 1] };
}
