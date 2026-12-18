import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '@/components/common/States';
import { Skeleton } from '@/components/ui/skeleton';
import { firstAllowedPath } from '@/components/layout/nav';
import { useMe } from '@/features/auth/api';
import { userCan } from '@/features/auth/useAuth';
import { useIsSandboxed } from '@/hooks/useReference';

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

/**
 * Common-figures pages (dashboard, monthly report): a hidden added brigade's brigadier is sent to shift entry instead
 * of an error; someone without the page's permission goes to the first page the menu offers them.
 */
export function RequireCommonAccess({ perm }: { perm: string }) {
  const { data: user } = useMe();
  const sandboxed = useIsSandboxed(user);
  const here = useLocation().pathname;
  if (!user) return <Navigate to="/login" replace />;
  if (sandboxed) return <Navigate to="/shift" replace />;
  if (!userCan(user, perm, 'read')) return <Navigate to={firstAllowedPath(user, sandboxed, here)} replace />;
  return <Outlet />;
}

/** Route-level gate: the user needs `read` on the permission key; otherwise they go to the first page they may open. */
export function RequirePerm({ perm }: { perm: string }) {
  const { data: user } = useMe();
  const sandboxed = useIsSandboxed(user);
  const here = useLocation().pathname;
  if (!user) return <Navigate to="/login" replace />;
  if (!userCan(user, perm, 'read')) return <Navigate to={firstAllowedPath(user, sandboxed, here)} replace />;
  return <Outlet />;
}
