import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireAuth, RequireRole } from './guards';
import {
  AuditPage,
  CatalogPage,
  DashboardPage,
  LoginPage,
  MonthlyReportPage,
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
      { index: true, element: <DashboardPage /> },
      { path: 'shift', element: <ShiftEntryPage /> },
      { path: 'shifts', element: <ShiftHistoryPage /> },
      { path: 'report', element: <MonthlyReportPage /> },
      { path: 'schedule', element: <SchedulePage /> },
      { path: 'profile', element: <ProfilePage /> },
      {
        element: <RequireRole roles={ADMIN} />,
        children: [
          { path: 'warehouse', element: <WarehousePage /> },
          { path: 'catalog', element: <CatalogPage /> },
          { path: 'users', element: <UsersPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'audit', element: <AuditPage /> },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
