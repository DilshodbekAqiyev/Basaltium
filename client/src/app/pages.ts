// Route pages, lazy-loaded so each page (and heavy deps like recharts) ships in its own chunk.
import { lazy } from 'react';

export const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
export const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
export const ShiftEntryPage = lazy(() => import('@/features/shift-entry/ShiftEntryPage'));
export const ShiftHistoryPage = lazy(() => import('@/features/shift-history/ShiftHistoryPage'));
export const MonthlyReportPage = lazy(() => import('@/features/monthly-report/MonthlyReportPage'));
export const WarehousePage = lazy(() => import('@/features/warehouse/WarehousePage'));
export const StockPage = lazy(() => import('@/features/warehouse/StockPage'));
export const SalesPage = lazy(() => import('@/features/sales/SalesPage'));
export const SparesPage = lazy(() => import('@/features/spares/SparesPage'));
export const AttendancePage = lazy(() => import('@/features/attendance/AttendancePage'));
export const SchedulePage =lazy(() => import('@/features/schedule/SchedulePage'));
export const CatalogPage = lazy(() => import('@/features/catalog/CatalogPage'));
export const NormsPage = lazy(() => import('@/features/catalog/NormsPage'));
export const UsersPage = lazy(() => import('@/features/users/UsersPage'));
export const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
export const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));
export const AuditPage = lazy(() => import('@/features/audit/AuditPage'));
export const TranslationsPage = lazy(() => import('@/features/i18n/TranslationsPage'));
export const DowntimePage = lazy(() => import('@/features/operations/DowntimePage'));
export const ScrapPage = lazy(() => import('@/features/operations/ScrapPage'));
export const DebtsPage = lazy(() => import('@/features/operations/DebtsPage'));
export const ApprovalsPage = lazy(() => import('@/features/approvals/ApprovalsPage'));
export const PermissionsPage = lazy(() => import('@/features/permissions/PermissionsPage'));
