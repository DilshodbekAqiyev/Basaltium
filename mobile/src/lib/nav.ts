// The sections of the app and who sees them: the same role rules as the web client's components/layout/nav.ts
// (and the server's route guards), with phone icons instead of the web ones.
import type { Ionicons } from '@expo/vector-icons';
import type { MessageKey } from '@/i18n/store';
import type { Role } from './types';

export type IconName = keyof typeof Ionicons.glyphMap;

export interface NavItem {
  /** Route of the screen, e.g. '/sales'. */
  to: string;
  label: MessageKey;
  icon: IconName;
  roles: readonly Role[];
  /** Common figures (dashboard, monthly report): closed to test-brigade brigadiers. */
  commonData?: boolean;
}

export interface NavGroup {
  label: MessageKey;
  items: NavItem[];
}

const STAFF: readonly Role[] = ['superadmin', 'brigadier', 'director', 'warehouse'];
export const EVERYONE: readonly Role[] = [...STAFF, 'ceo'];
const WAREHOUSE_VIEW: readonly Role[] = ['superadmin', 'director', 'warehouse'];
const STOCK_VIEW: readonly Role[] = [...WAREHOUSE_VIEW, 'sales'];
const ADMIN: readonly Role[] = ['superadmin'];
const SPARES_VIEW: readonly Role[] = ['superadmin', 'director', 'ceo', 'spares'];
const ATTENDANCE: readonly Role[] = ['superadmin', 'brigadier', 'director', 'ceo', 'hr'];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'nav.group.work',
    items: [
      { to: '/shift', label: 'nav.shift', icon: 'create-outline', roles: EVERYONE },
      { to: '/shifts', label: 'nav.shifts', icon: 'time-outline', roles: EVERYONE },
      { to: '/report', label: 'nav.report', icon: 'document-text-outline', roles: EVERYONE, commonData: true },
      { to: '/schedule', label: 'nav.schedule', icon: 'calendar-outline', roles: STAFF },
      { to: '/attendance', label: 'nav.attendance', icon: 'checkbox-outline', roles: ATTENDANCE },
    ],
  },
  {
    label: 'nav.group.warehouse',
    items: [
      { to: '/warehouse', label: 'nav.warehouse', icon: 'business-outline', roles: WAREHOUSE_VIEW, commonData: true },
      { to: '/stock', label: 'nav.stock', icon: 'cube-outline', roles: STOCK_VIEW, commonData: true },
      { to: '/sales', label: 'nav.sales', icon: 'receipt-outline', roles: STOCK_VIEW, commonData: true },
      { to: '/spares', label: 'nav.spares', icon: 'construct-outline', roles: SPARES_VIEW, commonData: true },
    ],
  },
  {
    label: 'nav.group.admin',
    items: [
      { to: '/catalog', label: 'nav.catalog', icon: 'book-outline', roles: ADMIN },
      { to: '/norms', label: 'nav.norms', icon: 'scale-outline', roles: ADMIN },
      { to: '/users', label: 'nav.users', icon: 'people-outline', roles: ADMIN },
      { to: '/settings', label: 'nav.settings', icon: 'settings-outline', roles: ADMIN },
      { to: '/audit', label: 'nav.audit', icon: 'list-outline', roles: ADMIN },
    ],
  },
];

/** `sandboxed`: the user is a hidden added brigade's brigadier (see useIsSandboxed). */
export function navForUser(user: { role: Role }, sandboxed: boolean): NavGroup[] {
  const visible = (item: NavItem): boolean => item.roles.includes(user.role) && !(sandboxed && item.commonData);
  return NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(visible) })).filter((group) => group.items.length > 0);
}

/** Roles that open the dashboard on the home tab (the others land on their own section). */
export const DASHBOARD_ROLES: readonly Role[] = EVERYONE;
