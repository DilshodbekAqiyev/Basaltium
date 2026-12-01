// Shared, rarely-changing reference data used across many pages.
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { BRIGADE_NUMBERS, isCoreBrigade, type BrigadeNumber, type BrigadeSettings, type CatalogDto, type CurrentShiftDto, type SettingsDto } from '@/lib/types';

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

export interface BrigadeInfo {
  number: BrigadeNumber;
  name: string;
  code: string;
  brigadierName: string;
  active: boolean;
  test: boolean;
}

function toInfo(n: BrigadeNumber, found: BrigadeSettings | undefined): BrigadeInfo {
  return {
    number: n,
    name: found?.name || `${n}-brigada`,
    code: found?.code || String(n),
    brigadierName: found?.brigadierName ?? '',
    active: found?.active ?? true,
    test: !isCoreBrigade(n),
  };
}

export interface Brigades {
  /** Core brigades first, then test brigades (active or not). */
  brigades: BrigadeInfo[];
  /** The four core brigades: report columns, dashboard and schedule. */
  coreBrigades: BrigadeInfo[];
  byNumber: (n: BrigadeNumber) => BrigadeInfo;
}

/** Brigade display info with sensible fallbacks while settings load. */
export function useBrigades(): Brigades {
  const { data } = useSettings();
  const stored = data?.brigades ?? [];
  const coreBrigades = BRIGADE_NUMBERS.map((n) => toInfo(n, stored.find((b) => b.number === n)));
  const testBrigades = stored.filter((b) => !isCoreBrigade(b.number)).map((b) => toInfo(b.number, b));
  const brigades = [...coreBrigades, ...testBrigades];
  return {
    brigades,
    coreBrigades,
    byNumber: (n) => brigades.find((b) => b.number === n) ?? toInfo(n, undefined),
  };
}
