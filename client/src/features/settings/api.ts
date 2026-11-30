import { useMutation, useQueryClient } from '@tanstack/react-query';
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
