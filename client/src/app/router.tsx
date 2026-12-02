import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { HomeRoute, RequireAuth, RequireRole, RequireCommonAccess } from './guards';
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
        index: true,
        element: (
          <HomeRoute>
            <DashboardPage />
          </HomeRoute>
        ),
      },
      { path: 'shift', element: <ShiftEntryPage /> },
      { path: 'shifts', element: <ShiftHistoryPage /> },
      { element: <RequireCommonAccess />, children: [{ path: 'report', element: <MonthlyReportPage /> }] },
      { path: 'schedule', element: <SchedulePage /> },
      { path: 'profile', element: <ProfilePage /> },
      {
        element: <RequireRole roles={ADMIN} />,
        children: [
          { path: 'warehouse', element: <WarehousePage /> },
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
