import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireAuth, RequireRole, RequireCommonAccess } from './guards';
import {
  AuditPage,
  CatalogPage,
  DashboardPage,
  LoginPage,
  MonthlyReportPage,
  NormsPage,
  ProfilePage,
  SchedulePage,
  SettingsPage,
  ShiftEntryPage,
  ShiftHistoryPage,
  UsersPage,
  WarehousePage,
} from './pages';
import { RouteError } from './RouteError';

const ADMIN = ['superadmin'] as const;
/** The general director (ceo) only reads the dashboard, shift sheets and monthly report (no schedule, no warehouse). */
const STAFF = ['superadmin', 'brigadier', 'director', 'warehouse'] as const;
const REPORT_VIEWERS = [...STAFF, 'ceo'] as const;
const WAREHOUSE_VIEW = ['superadmin', 'director', 'warehouse'] as const;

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
      { path: 'profile', element: <ProfilePage /> },
      {
        element: <RequireRole roles={WAREHOUSE_VIEW} />,
        children: [{ path: 'warehouse', element: <WarehousePage /> }],
      },
      {
        element: <RequireRole roles={ADMIN} />,
        children: [
          { path: 'catalog', element: <CatalogPage /> },
          { path: 'norms', element: <NormsPage /> },
          { path: 'users', element: <UsersPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'audit', element: <AuditPage /> },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
