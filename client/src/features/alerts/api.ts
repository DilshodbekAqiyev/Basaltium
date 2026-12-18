import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Role } from '@/lib/types';

/** Who gets a warning: the named people, or (null) everyone holding one of the rule's default roles. */
export interface AlertRule {
  enabled: boolean;
  recipients: string[] | null;
}

/** The administrator's alert rules (server services/alerts.ts). */
export interface AlertConfig {
  lowStock: AlertRule & { coverDays: number };
  normDeviation: AlertRule & { thresholdPct: number };
  lateShift: { enabled: boolean; delayMinutes: number };
}

export interface AlertCandidate {
  id: string;
  name: string;
  username: string;
  role: Role;
  brigade: number | null;
  /** Whether the person has linked Telegram; without it the warning reaches the app only. */
  telegram: boolean;
}

export interface AlertsReply {
  config: AlertConfig;
  defaultRoles: Record<'lowStock' | 'normDeviation', Role[]>;
  candidates: AlertCandidate[];
}

export const alertsKey = ['alerts'] as const;

export function useAlerts() {
  return useQuery({ queryKey: alertsKey, queryFn: ({ signal }) => api.get<AlertsReply>('/alerts', undefined, signal) });
}

export function useSaveAlerts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AlertConfig) => api.put<AlertConfig>('/alerts', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: alertsKey }),
  });
}
