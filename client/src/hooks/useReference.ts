// Shared, rarely-changing reference data used across many pages.
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { BRIGADE_NUMBERS, isCoreBrigade, isSandboxedBrigadier, type BrigadeNumber, type Role, type BrigadeSettings, type CatalogDto, type CurrentShiftDto, type SettingsDto } from '@/lib/types';

export const settingsKey = ['settings'] as const;
export const catalogKey = ['catalog'] as const;
export const currentShiftKey = ['shift', 'current'] as const;

export function useSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: ({ signal }) => api.get<SettingsDto>('/settings', undefined, signal),
    // Short: brigade visibility (showInReports) decides a brigadier's nav and access.
    staleTime: 60_000,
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
  /** Added brigade (number > 4). */
  test: boolean;
  /** Figures public in the app: core brigades, or an added one the superadmin shows somewhere. */
  shown: boolean;
  /** The superadmin's choice for the in-app monthly report. */
  inReport: boolean;
  /** The superadmin's choice for the dashboard. */
  inDashboard: boolean;
}

function toInfo(n: BrigadeNumber, found: BrigadeSettings | undefined): BrigadeInfo {
  return {
    number: n,
    name: found?.name || `${n}-brigada`,
    code: found?.code || String(n),
    brigadierName: found?.brigadierName ?? '',
    active: found?.active ?? true,
    test: !isCoreBrigade(n),
    shown: isCoreBrigade(n) || found?.showInReports === true || found?.showInDashboard === true,
    inReport: found ? found.showInReports : isCoreBrigade(n),
    inDashboard: found ? found.showInDashboard : isCoreBrigade(n),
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

/** A brigadier of a hidden added brigade: common pages are closed (the server answers 403). */
export function useIsSandboxed(user: { role: Role; brigade: number | null } | null | undefined): boolean {
  const { data } = useSettings();
  // Unknown while settings load: the server still answers 403, so no page is redirected on a guess.
  return user && data ? isSandboxedBrigadier(user, data.brigades) : false;
}
