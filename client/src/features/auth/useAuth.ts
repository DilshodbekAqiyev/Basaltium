import type { Grants, PermAction, UserDto } from '@/lib/types';
import { useMe } from './api';

/** Whether a user holds `action` on permission `key` (the grid lives on the server: domain/permissionRegistry.ts). */
export function userCan(user: Pick<UserDto, 'role' | 'permissions'>, key: string, action: PermAction = 'read'): boolean {
  if (user.role === 'superadmin') return true;
  return Boolean((user.permissions as Grants | undefined)?.[key]?.includes(action));
}

export interface AuthState {
  user: UserDto;
  isSuperadmin: boolean;
  /** `can('sales', 'delete')`: the permission grid decides, the admin may do everything. */
  can: (key: string, action?: PermAction) => boolean;
  /** Sees every brigade's shifts (everyone who reads shift sheets but is not tied to a brigade). */
  canViewAll: boolean;
  /** Changes the shift schedule. */
  canEditSchedule: boolean;
  /** Enters raw-material receipts. */
  canEditReceipts: boolean;
  /** Saves the daily warehouse form's raw-material intake and the month's opening balances. */
  canEditWarehouse: boolean;
  /** Records, edits and cancels sales (nakladnoys). */
  canEditSales: boolean;
  /** Enters and edits the internal warehouse (spare parts). */
  canEditSpares: boolean;
}

/** Only valid inside protected routes, where the guard guarantees a user. */
export function useAuth(): AuthState {
  const { data } = useMe();
  if (!data) throw new Error('useAuth must be used inside a protected route');
  const can = (key: string, action: PermAction = 'read'): boolean => userCan(data, key, action);
  return {
    user: data,
    isSuperadmin: data.role === 'superadmin',
    can,
    canViewAll: data.role !== 'brigadier' && can('shifts', 'read'),
    canEditSchedule: can('schedule', 'update'),
    canEditReceipts: can('receipts', 'create'),
    canEditWarehouse: can('warehouse', 'update'),
    canEditSales: can('sales', 'create') || can('sales', 'update'),
    canEditSpares: can('spares', 'update'),
  };
}
