import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '@/components/common/States';
import { Skeleton } from '@/components/ui/skeleton';
import { useMe } from '@/features/auth/api';
import { useIsSandboxed } from '@/hooks/useReference';
import type { Role } from '@/lib/types';

function FullScreenLoader() {
  return (
    <div className="flex min-h-svh items-center justify-center" aria-busy="true">
      <div className="flex flex-col items-center gap-3">
        <Skeleton className="size-10 rounded-xl" />
        <Skeleton className="h-3 w-24" />
      </div>
    </div>
  );
}

/** Renders children only for a signed-in user; otherwise redirects to /login. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data: user, isLoading, error, refetch } = useMe();
  const location = useLocation();

  if (isLoading) return <FullScreenLoader />;
  if (error) {
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorState error={error} onRetry={() => void refetch()} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}

/** Index route: brigadiers start on shift entry, superadmins on the dashboard. */
export function HomeRoute({ children }: { children: ReactNode }) {
  const { data: user } = useMe();
  if (user?.role === 'brigadier') return <Navigate to="/shift" replace />;
  return <>{children}</>;
}

/** Common-figures pages: a hidden added brigade's brigadier is sent to shift entry instead of an error. */
export function RequireCommonAccess() {
  const { data: user } = useMe();
  const sandboxed = useIsSandboxed(user);
  if (sandboxed) return <Navigate to="/shift" replace />;
  return <Outlet />;
}

/** Route-level role gate; brigadiers hitting an admin page go back to the dashboard. */
export function RequireRole({ roles }: { roles: readonly Role[] }) {
  const { data: user } = useMe();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}
