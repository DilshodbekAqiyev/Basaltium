import type { UserDto } from '@/lib/types';
import { useMe } from './api';

export interface AuthState {
  user: UserDto;
  isSuperadmin: boolean;
  /** Sees every brigade's shifts: the superadmin and the read-only viewers (director, warehouse manager). */
  canViewAll: boolean;
  /** Changes the shift schedule: the superadmin and the production director. */
  canEditSchedule: boolean;
  /** Enters raw-material receipts: the superadmin and the production director. */
  canEditReceipts: boolean;
}

/** Only valid inside protected routes, where the guard guarantees a user. */
export function useAuth(): AuthState {
  const { data } = useMe();
  if (!data) throw new Error('useAuth must be used inside a protected route');
  const isSuperadmin = data.role === 'superadmin';
  const isViewer = data.role === 'director' || data.role === 'warehouse' || data.role === 'ceo';
  const canEditSchedule = isSuperadmin || data.role === 'director';
  return { user: data, isSuperadmin, canViewAll: isSuperadmin || isViewer, canEditSchedule, canEditReceipts: canEditSchedule };
}
