import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Ban,
  Boxes,
  CalendarRange,
  ClipboardCheck,
  ClipboardPen,
  FileSpreadsheet,
  History,
  Languages,
  LayoutDashboard,
  Hourglass,
  ReceiptText,
  Wallet,
  Scale,
  ScrollText,
  ShieldCheck,
  Wrench,
  Settings,
  UserCheck,
  UserRound,
  Users,
  Warehouse,
} from 'lucide-react';
import { userCan } from '@/features/auth/useAuth';
import type { MessageKey } from '@/i18n/store';
import type { UserDto } from '@/lib/types';

export interface NavItem {
  to: string;
  /** Translation key of the menu text. */
  label: MessageKey;
  icon: LucideIcon;
  /** Permission key whose `read` opens the page (domain/permissionRegistry.ts); none = every signed-in user. */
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
      { to: '/', label: 'nav.home', icon: LayoutDashboard, perm: 'dashboard', commonData: true },
      { to: '/shift', label: 'nav.shift', icon: ClipboardPen, perm: 'shifts' },
      { to: '/shifts', label: 'nav.shifts', icon: History, perm: 'shifts' },
      { to: '/report', label: 'nav.report', icon: FileSpreadsheet, perm: 'report', commonData: true },
      { to: '/downtime', label: 'nav.downtime', icon: Hourglass, perm: 'downtime' },
      { to: '/scrap', label: 'nav.scrap', icon: Ban, perm: 'scrap' },
      { to: '/schedule', label: 'nav.schedule', icon: CalendarRange, perm: 'schedule' },
      { to: '/attendance', label: 'nav.attendance', icon: UserCheck, perm: 'attendance' },
    ],
  },
  {
    label: 'nav.group.warehouse',
    items: [
      { to: '/warehouse', label: 'nav.warehouse', icon: Warehouse, perm: 'warehouse', commonData: true },
      { to: '/stock', label: 'nav.stock', icon: Boxes, perm: 'stock', commonData: true },
      { to: '/sales', label: 'nav.sales', icon: ReceiptText, perm: 'sales', commonData: true },
      { to: '/debts', label: 'nav.debts', icon: Wallet, perm: 'debts', commonData: true },
      { to: '/approvals', label: 'nav.approvals', icon: ClipboardCheck, perm: 'shiftApproval', commonData: true },
      { to: '/spares', label: 'nav.spares', icon: Wrench, perm: 'spares', commonData: true },
    ],
  },
  {
    label: 'nav.group.admin',
    items: [
      { to: '/catalog', label: 'nav.catalog', icon: BookOpen, perm: 'catalog' },
      { to: '/norms', label: 'nav.norms', icon: Scale, perm: 'norms' },
      { to: '/users', label: 'nav.users', icon: Users, perm: 'users' },
      { to: '/permissions', label: 'nav.permissions', icon: ShieldCheck, perm: 'permissions' },
      { to: '/settings', label: 'nav.settings', icon: Settings, perm: 'settings' },
      { to: '/translations', label: 'nav.translations', icon: Languages, perm: 'translations' },
      { to: '/audit', label: 'nav.audit', icon: ScrollText, perm: 'audit' },
      { to: '/profile', label: 'nav.profile', icon: UserRound, perm: null },
    ],
  },
];

type NavUser = Pick<UserDto, 'role' | 'brigade' | 'permissions'>;

/** `sandboxed`: the user is a hidden added brigade's brigadier (see useIsSandboxed). */
export function navForUser(user: NavUser, sandboxed: boolean): NavGroup[] {
  const visible = (item: NavItem): boolean => (item.perm === null || userCan(user, item.perm, 'read')) && !(sandboxed && item.commonData);
  return NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(visible) })).filter((group) => group.items.length > 0);
}

/** First menu page the user may open (where a closed page sends them); the profile is open to everyone. */
export function firstAllowedPath(user: NavUser, sandboxed: boolean, except?: string): string {
  const items = navForUser(user, sandboxed).flatMap((g) => g.items);
  return (items.find((i) => i.to !== except) ?? { to: '/profile' }).to;
}
