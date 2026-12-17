import type { UserDto } from '@/lib/types';
import { useMe } from './api';

export interface AuthState {
  user: UserDto;
  isSuperadmin: boolean;
  /** Sees every brigade's shifts: the superadmin and the read-only viewers (director, warehouse manager). */
  canViewAll: boolean;
  /** Changes the shift schedule: the superadmin and the production director. */
  canEditSchedule: boolean;
  /** Enters raw-material receipts: the superadmin and the production director (the warehouse manager only reads). */
  canEditReceipts: boolean;
  /** Saves the daily warehouse form's raw-material intake and the month's opening balances: the superadmin and the production director. */
  canEditWarehouse: boolean;
  /** Records, edits and cancels sales (nakladnoys): the superadmin, the warehouse manager and the sales department. */
  canEditSales: boolean;
  /** Enters and edits the internal warehouse (spare parts): the superadmin and its owner. */
  canEditSpares: boolean;
}

/** Only valid inside protected routes, where the guard guarantees a user. */
export function useAuth(): AuthState {
  const { data } = useMe();
  if (!data) throw new Error('useAuth must be used inside a protected route');
  const isSuperadmin = data.role === 'superadmin';
  const isViewer = data.role === 'director' || data.role === 'warehouse' || data.role === 'ceo';
  const canEditSchedule = isSuperadmin || data.role === 'director';
  const isWarehouseManager = data.role === 'warehouse';
  return {
    user: data,
    isSuperadmin,
    canViewAll: isSuperadmin || isViewer,
    canEditSchedule,
    canEditReceipts: canEditSchedule,
    canEditWarehouse: canEditSchedule,
    canEditSales: isSuperadmin || isWarehouseManager || data.role === 'sales',
    canEditSpares: isSuperadmin || data.role === 'spares',
  };
}
