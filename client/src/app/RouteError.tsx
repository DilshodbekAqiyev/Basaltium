import { AlertTriangle } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';

function describe(error: unknown): string {
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`;
  if (error instanceof Error) {
    // A stale chunk after a redeploy fails to load: a reload fetches the new build.
    if (/dynamically imported module|Failed to fetch/i.test(error.message)) {
      return 'Ilovaning yangi versiyasi chiqdi. Sahifani yangilang.';
    }
    return error.message;
  }
  return "Noma'lum xatolik";
}

export function RouteError() {
  const error = useRouteError();
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="max-w-md text-center">
        <AlertTriangle className="mx-auto size-10 text-destructive" aria-hidden />
        <h1 className="mt-4 text-lg font-semibold">Kutilmagan xatolik yuz berdi</h1>
        <p className="mt-2 text-sm text-muted-foreground">{describe(error)}</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="outline" onClick={() => window.location.assign('/')}>
            Bosh sahifa
          </Button>
          <Button onClick={() => window.location.reload()}>Sahifani yangilash</Button>
        </div>
      </div>
    </div>
  );
}
