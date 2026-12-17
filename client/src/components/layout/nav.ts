import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Boxes,
  CalendarRange,
  ClipboardPen,
  FileSpreadsheet,
  History,
  Languages,
  LayoutDashboard,
  ReceiptText,
  Scale,
  ScrollText,
  Wrench,
  Settings,
  UserCheck,
  UserRound,
  Users,
  Warehouse,
} from 'lucide-react';
import type { MessageKey } from '@/i18n/store';
import type { Role } from '@/lib/types';

export interface NavItem {
  to: string;
  /** Translation key of the menu text. */
  label: MessageKey;
  icon: LucideIcon;
  roles: readonly Role[];
  /** Common figures (dashboard, monthly report): closed to test-brigade brigadiers. */
  commonData?: boolean;
}

export interface NavGroup {
  label: MessageKey;
  items: NavItem[];
}

/** Staff who work with shifts, the schedule and the warehouse (the general director only reads reports, see EVERYONE). */
const STAFF: readonly Role[] = ['superadmin', 'brigadier', 'director', 'warehouse'];
const EVERYONE: readonly Role[] = [...STAFF, 'ceo'];
/** The raw-material "Ombor" section (receipts, daily form, opening balances): the admin and the production director. */
const WAREHOUSE_VIEW: readonly Role[] = ['superadmin', 'director'];
/** Finished-goods stock and sales: the warehouse manager and the sales department work these. */
const STOCK_VIEW: readonly Role[] = [...WAREHOUSE_VIEW, 'warehouse', 'sales'];
const ADMIN: readonly Role[] = ['superadmin'];
/** Internal warehouse (spare parts): its owner and the admin work it, both directors read it. */
const SPARES_VIEW: readonly Role[] = ['superadmin', 'director', 'ceo', 'spares'];
/** Attendance sheet: brigadiers and the admin fill it; the production director, the HR head and the general director read it. */
const ATTENDANCE: readonly Role[] = ['superadmin', 'brigadier', 'director', 'ceo', 'hr'];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'nav.group.work',
    items: [
      { to: '/', label: 'nav.home', icon: LayoutDashboard, roles: EVERYONE, commonData: true },
      { to: '/shift', label: 'nav.shift', icon: ClipboardPen, roles: EVERYONE },
      { to: '/shifts', label: 'nav.shifts', icon: History, roles: EVERYONE },
      { to: '/report', label: 'nav.report', icon: FileSpreadsheet, roles: EVERYONE, commonData: true },
      { to: '/schedule', label: 'nav.schedule', icon: CalendarRange, roles: STAFF },
      { to: '/attendance', label: 'nav.attendance', icon: UserCheck, roles: ATTENDANCE },
    ],
  },
  {
    label: 'nav.group.warehouse',
    items: [
      { to: '/warehouse', label: 'nav.warehouse', icon: Warehouse, roles: WAREHOUSE_VIEW, commonData: true },
      { to: '/stock', label: 'nav.stock', icon: Boxes, roles: STOCK_VIEW, commonData: true },
      { to: '/sales', label: 'nav.sales', icon: ReceiptText, roles: STOCK_VIEW, commonData: true },
      { to: '/spares', label: 'nav.spares', icon: Wrench, roles: SPARES_VIEW, commonData: true },
    ],
  },
  {
    label: 'nav.group.admin',
    items: [
      { to: '/catalog', label: 'nav.catalog', icon: BookOpen, roles: ADMIN },
      { to: '/norms', label: 'nav.norms', icon: Scale, roles: ADMIN },
      { to: '/users', label: 'nav.users', icon: Users, roles: ADMIN },
      { to: '/settings', label: 'nav.settings', icon: Settings, roles: ADMIN },
      { to: '/translations', label: 'nav.translations', icon: Languages, roles: ADMIN },
      { to: '/audit', label: 'nav.audit', icon: ScrollText, roles: ADMIN },
      { to: '/profile', label: 'nav.profile', icon: UserRound, roles: [...EVERYONE, 'hr', 'sales', 'spares'] },
    ],
  },
];

/** `sandboxed`: the user is a hidden added brigade's brigadier (see useIsSandboxed). */
export function navForUser(user: { role: Role; brigade: number | null }, sandboxed: boolean): NavGroup[] {
  const visible = (item: NavItem): boolean => item.roles.includes(user.role) && !(sandboxed && item.commonData);
  return NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(visible) })).filter((group) => group.items.length > 0);
}
