import { AlertTriangle } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useT, type MessageKey } from '@/i18n/store';

function describe(error: unknown, t: (key: MessageKey) => string): string {
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`;
  if (error instanceof Error) {
    // A stale chunk after a redeploy fails to load: a reload fetches the new build.
    if (/dynamically imported module|Failed to fetch/i.test(error.message)) {
      return t('routeError.newVersion');
    }
    return error.message;
  }
  return t('err.unknown');
}

export function RouteError() {
  const t = useT();
  const error = useRouteError();
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="max-w-md text-center">
        <AlertTriangle className="mx-auto size-10 text-destructive" aria-hidden />
        <h1 className="mt-4 text-lg font-semibold">{t('routeError.title')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{describe(error, t)}</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="outline" onClick={() => window.location.assign('/')}>
            {t('routeError.home')}
          </Button>
          <Button onClick={() => window.location.reload()}>{t('routeError.reload')}</Button>
        </div>
      </div>
    </div>
  );
}
