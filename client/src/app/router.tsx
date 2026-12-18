import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireAuth, RequirePerm, RequireCommonAccess } from './guards';
import {
  AttendancePage,
  ApprovalsPage,
  DebtsPage,
  DowntimePage,
  ScrapPage,
  AuditPage,
  CatalogPage,
  DashboardPage,
  LoginPage,
  MonthlyReportPage,
  NormsPage,
  PermissionsPage,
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
        element: <RequireCommonAccess perm="dashboard" />,
        children: [{ index: true, element: <DashboardPage /> }],
      },
      {
        element: <RequirePerm perm="shifts" />,
        children: [
          { path: 'shift', element: <ShiftEntryPage /> },
          { path: 'shifts', element: <ShiftHistoryPage /> },
          {
            element: <RequireCommonAccess perm="report" />,
            children: [{ path: 'report', element: <MonthlyReportPage /> }],
          },
        ],
      },
      {
        element: <RequirePerm perm="schedule" />,
        children: [{ path: 'schedule', element: <SchedulePage /> }],
      },
      {
        element: <RequirePerm perm="attendance" />,
        children: [{ path: 'attendance', element: <AttendancePage /> }],
      },
      { path: 'profile', element: <ProfilePage /> },
      {
        element: <RequirePerm perm="warehouse" />,
        children: [{ path: 'warehouse', element: <WarehousePage /> }],
      },
      {
        element: <RequirePerm perm="stock" />,
        children: [{ path: 'stock', element: <StockPage /> }],
      },
      {
        element: <RequirePerm perm="sales" />,
        children: [{ path: 'sales', element: <SalesPage /> }],
      },
      {
        element: <RequirePerm perm="shiftApproval" />,
        children: [{ path: 'approvals', element: <ApprovalsPage /> }],
      },
      {
        element: <RequirePerm perm="downtime" />,
        children: [{ path: 'downtime', element: <DowntimePage /> }],
      },
      {
        element: <RequirePerm perm="scrap" />,
        children: [{ path: 'scrap', element: <ScrapPage /> }],
      },
      {
        element: <RequirePerm perm="debts" />,
        children: [{ path: 'debts', element: <DebtsPage /> }],
      },
      {
        element: <RequirePerm perm="spares" />,
        children: [{ path: 'spares', element: <SparesPage /> }],
      },
      {
        element: <RequirePerm perm="catalog" />,
        children: [{ path: 'catalog', element: <CatalogPage /> }],
      },
      {
        element: <RequirePerm perm="norms" />,
        children: [{ path: 'norms', element: <NormsPage /> }],
      },
      {
        element: <RequirePerm perm="users" />,
        children: [{ path: 'users', element: <UsersPage /> }],
      },
      {
        element: <RequirePerm perm="permissions" />,
        children: [{ path: 'permissions', element: <PermissionsPage /> }],
      },
      {
        element: <RequirePerm perm="settings" />,
        children: [{ path: 'settings', element: <SettingsPage /> }],
      },
      {
        element: <RequirePerm perm="translations" />,
        children: [{ path: 'translations', element: <TranslationsPage /> }],
      },
      {
        element: <RequirePerm perm="audit" />,
        children: [{ path: 'audit', element: <AuditPage /> }],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
