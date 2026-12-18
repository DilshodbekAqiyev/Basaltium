// The sections of the app and who sees them: the same permission keys as the web client's components/layout/nav.ts
// (and the server's route guards, see server/src/domain/permissionRegistry.ts), with phone icons instead of the web ones.
import type { Ionicons } from '@expo/vector-icons';
import { userCan } from '@/features/auth/useAuth';
import type { MessageKey } from '@/i18n/store';
import type { UserDto } from './types';

export type IconName = keyof typeof Ionicons.glyphMap;

export interface NavItem {
  /** Route of the screen, e.g. '/sales'. */
  to: string;
  label: MessageKey;
  icon: IconName;
  /** Permission key whose `read` opens the screen; none = every signed-in user. */
  perm: string | null;
  /** Common figures (dashboard, monthly report): closed to test-brigade brigadiers. */
  commonData?: boolean;
}

export interface NavGroup {
  label: MessageKey;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'nav.group.work',
    items: [
      { to: '/shift', label: 'nav.shift', icon: 'create-outline', perm: 'shifts' },
      { to: '/shifts', label: 'nav.shifts', icon: 'time-outline', perm: 'shifts' },
      { to: '/report', label: 'nav.report', icon: 'document-text-outline', perm: 'report', commonData: true },
      { to: '/schedule', label: 'nav.schedule', icon: 'calendar-outline', perm: 'schedule' },
      { to: '/attendance', label: 'nav.attendance', icon: 'checkbox-outline', perm: 'attendance' },
      { to: '/downtime', label: 'nav.downtime', icon: 'pause-circle-outline', perm: 'downtime' },
      { to: '/scrap', label: 'nav.scrap', icon: 'trash-bin-outline', perm: 'scrap' },
    ],
  },
  {
    label: 'nav.group.warehouse',
    items: [
      { to: '/warehouse', label: 'nav.warehouse', icon: 'business-outline', perm: 'warehouse', commonData: true },
      { to: '/stock', label: 'nav.stock', icon: 'cube-outline', perm: 'stock', commonData: true },
      { to: '/sales', label: 'nav.sales', icon: 'receipt-outline', perm: 'sales', commonData: true },
      { to: '/spares', label: 'nav.spares', icon: 'construct-outline', perm: 'spares', commonData: true },
      { to: '/debts', label: 'nav.debts', icon: 'wallet-outline', perm: 'debts', commonData: true },
    ],
  },
  {
    label: 'nav.group.admin',
    items: [
      { to: '/catalog', label: 'nav.catalog', icon: 'book-outline', perm: 'catalog' },
      { to: '/norms', label: 'nav.norms', icon: 'scale-outline', perm: 'norms' },
      { to: '/users', label: 'nav.users', icon: 'people-outline', perm: 'users' },
      { to: '/permissions', label: 'nav.permissions', icon: 'shield-checkmark-outline', perm: 'permissions' },
      { to: '/settings', label: 'nav.settings', icon: 'settings-outline', perm: 'settings' },
      { to: '/audit', label: 'nav.audit', icon: 'list-outline', perm: 'audit' },
    ],
  },
];

type NavUser = Pick<UserDto, 'role' | 'permissions'>;

/** `sandboxed`: the user is a hidden added brigade's brigadier (see useIsSandboxed). */
export function navForUser(user: NavUser, sandboxed: boolean): NavGroup[] {
  const visible = (item: NavItem): boolean => (item.perm === null || userCan(user, item.perm, 'read')) && !(sandboxed && item.commonData);
  return NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(visible) })).filter((group) => group.items.length > 0);
}

/** Whether the home tab shows the dashboard (the others land on their own section). */
export const canOpenDashboard = (user: NavUser): boolean => userCan(user, 'dashboard', 'read');
