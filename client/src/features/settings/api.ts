import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { settingsKey } from '@/hooks/useReference';
import type { SettingsDto } from '@/lib/types';

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsDto) => api.put<SettingsDto>('/settings', input),
    onSuccess: (data) => {
      qc.setQueryData(settingsKey, data);
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

/** The administrator's system switches (server services/features.ts). */
export interface Features {
  biometricEnabled: boolean;
  shiftApproval: boolean;
}

export const featuresKey = ['features'] as const;

export function useFeatures() {
  return useQuery({ queryKey: featuresKey, queryFn: ({ signal }) => api.get<Features>('/features', undefined, signal) });
}

export function useSaveFeatures() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Features) => api.put<Features>('/features', input),
    onSuccess: (data) => {
      qc.setQueryData(featuresKey, data);
      // Switching approval changes which packs the figures count.
      void qc.invalidateQueries({ queryKey: ['shift-approvals'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['report'] });
    },
  });
}
