import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireAuth, RequireRole, RequireCommonAccess } from './guards';
import {
  AttendancePage,
  AuditPage,
  CatalogPage,
  DashboardPage,
  LoginPage,
  MonthlyReportPage,
  NormsPage,
  ProfilePage,
  SalesPage,
  SchedulePage,
  SettingsPage,
  ShiftEntryPage,
  ShiftHistoryPage,
  SparesPage,
  StockPage,
  TranslationsPage,
  UsersPage,
  WarehousePage,
} from './pages';
import { RouteError } from './RouteError';

const ADMIN = ['superadmin'] as const;
/** The general director (ceo) only reads the dashboard, shift sheets and monthly report (no schedule, no warehouse). */
const STAFF = ['superadmin', 'brigadier', 'director', 'warehouse'] as const;
const REPORT_VIEWERS = [...STAFF, 'ceo'] as const;
/** The raw-material "Ombor" section (receipts, daily form, opening balances): the admin and the production director. */
const WAREHOUSE_VIEW = ['superadmin', 'director'] as const;
/** Finished-goods stock and sales: the warehouse manager and the sales department work these. */
const STOCK_VIEW = [...WAREHOUSE_VIEW, 'warehouse', 'sales'] as const;
/** Attendance sheet: edited by the brigade's brigadier and the admin, read by the director, the HR head and the general director. */
const ATTENDANCE = ['superadmin', 'brigadier', 'director', 'ceo', 'hr'] as const;
/** Internal warehouse (spare parts): kept by its owner and the admin, read by both directors. */
const SPARES_VIEW = ['superadmin', 'director', 'ceo', 'spares'] as const;

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      {
        element: <RequireCommonAccess />,
        children: [{ index: true, element: <DashboardPage /> }],
      },
      {
        element: <RequireRole roles={REPORT_VIEWERS} />,
        children: [
          { path: 'shift', element: <ShiftEntryPage /> },
          { path: 'shifts', element: <ShiftHistoryPage /> },
          {
            element: <RequireCommonAccess />,
            children: [{ path: 'report', element: <MonthlyReportPage /> }],
          },
        ],
      },
      {
        element: <RequireRole roles={STAFF} />,
        children: [{ path: 'schedule', element: <SchedulePage /> }],
      },
      {
        element: <RequireRole roles={ATTENDANCE} />,
        children: [{ path: 'attendance', element: <AttendancePage /> }],
      },
      { path: 'profile', element: <ProfilePage /> },
      {
        element: <RequireRole roles={WAREHOUSE_VIEW} />,
        children: [{ path: 'warehouse', element: <WarehousePage /> }],
      },
      {
        element: <RequireRole roles={STOCK_VIEW} />,
        children: [
          { path: 'stock', element: <StockPage /> },
          { path: 'sales', element: <SalesPage /> },
        ],
      },
      {
        element: <RequireRole roles={SPARES_VIEW} />,
        children: [{ path: 'spares', element: <SparesPage /> }],
      },
      {
        element: <RequireRole roles={ADMIN} />,
        children: [
          { path: 'catalog', element: <CatalogPage /> },
          { path: 'norms', element: <NormsPage /> },
          { path: 'users', element: <UsersPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'translations', element: <TranslationsPage /> },
          { path: 'audit', element: <AuditPage /> },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
