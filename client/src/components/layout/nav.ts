import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Boxes,
  CalendarRange,
  ClipboardPen,
  FileSpreadsheet,
  History,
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
import type { Role } from '@/lib/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: readonly Role[];
  /** Common figures (dashboard, monthly report): closed to test-brigade brigadiers. */
  commonData?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Staff who work with shifts, the schedule and the warehouse (the general director only reads reports, see EVERYONE). */
const STAFF: readonly Role[] = ['superadmin', 'brigadier', 'director', 'warehouse'];
const EVERYONE: readonly Role[] = [...STAFF, 'ceo'];
const WAREHOUSE_VIEW: readonly Role[] = ['superadmin', 'director', 'warehouse'];
/** Finished-goods stock: the warehouse side plus the sales department. */
const STOCK_VIEW: readonly Role[] = [...WAREHOUSE_VIEW, 'sales'];
const ADMIN: readonly Role[] = ['superadmin'];
/** Internal warehouse (spare parts): its owner and the admin work it, both directors read it. */
const SPARES_VIEW: readonly Role[] = ['superadmin', 'director', 'ceo', 'spares'];
/** Attendance sheet: brigadiers and the admin fill it; the production director, the HR head and the general director read it. */
const ATTENDANCE: readonly Role[] = ['superadmin', 'brigadier', 'director', 'ceo', 'hr'];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Ish',
    items: [
      { to: '/', label: 'Bosh sahifa', icon: LayoutDashboard, roles: EVERYONE, commonData: true },
      { to: '/shift', label: 'Smena hisoboti', icon: ClipboardPen, roles: EVERYONE },
      { to: '/shifts', label: 'Smenalar tarixi', icon: History, roles: EVERYONE },
      { to: '/report', label: 'Oylik hisobot', icon: FileSpreadsheet, roles: EVERYONE, commonData: true },
      { to: '/schedule', label: 'Smena jadvali', icon: CalendarRange, roles: STAFF },
      { to: '/attendance', label: 'Tabel', icon: UserCheck, roles: ATTENDANCE },
    ],
  },
  {
    label: 'Omborxona',
    items: [
      { to: '/warehouse', label: 'Ombor', icon: Warehouse, roles: WAREHOUSE_VIEW, commonData: true },
      { to: '/stock', label: "Tayyor mahsulot qoldig'i", icon: Boxes, roles: STOCK_VIEW, commonData: true },
      { to: '/sales', label: 'Sotuv', icon: ReceiptText, roles: STOCK_VIEW, commonData: true },
      { to: '/spares', label: 'Ichki ombor', icon: Wrench, roles: SPARES_VIEW, commonData: true },
    ],
  },
  {
    label: 'Boshqaruv',
    items: [
      { to: '/catalog', label: "Ma'lumotnomalar", icon: BookOpen, roles: ADMIN },
      { to: '/norms', label: "Me'yorlar", icon: Scale, roles: ADMIN },
      { to: '/users', label: 'Foydalanuvchilar', icon: Users, roles: ADMIN },
      { to: '/settings', label: 'Sozlamalar', icon: Settings, roles: ADMIN },
      { to: '/audit', label: 'Audit', icon: ScrollText, roles: ADMIN },
      { to: '/profile', label: 'Profil', icon: UserRound, roles: [...EVERYONE, 'hr', 'sales', 'spares'] },
    ],
  },
];

/** `sandboxed`: the user is a hidden added brigade's brigadier (see useIsSandboxed). */
export function navForUser(user: { role: Role; brigade: number | null }, sandboxed: boolean): NavGroup[] {
  const visible = (item: NavItem): boolean => item.roles.includes(user.role) && !(sandboxed && item.commonData);
  return NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(visible) })).filter((group) => group.items.length > 0);
}
