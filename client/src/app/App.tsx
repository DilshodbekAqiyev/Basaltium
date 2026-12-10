import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { meKey } from '@/features/auth/api';
import { useTranslationSync } from '@/features/i18n/api';
import { useLanguage } from '@/i18n/store';
import { ApiError, onUnauthorized } from '@/lib/api';
import { router } from './router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 2;
      },
    },
  },
});

/**
 * Any 401 from the API ends the session. The `me` query is set to null first so its live observers
 * (RequireAuth) are notified and render <Navigate to="/login">; only then is every other cached query dropped.
 * Clearing the whole cache first would orphan those observers and leave the user on a dead page.
 */
function useSessionExpiry() {
  useEffect(
    () =>
      onUnauthorized(() => {
        if (!queryClient.getQueryData(meKey)) return;
        queryClient.setQueryData(meKey, null);
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== meKey[0] });
      }),
    [],
  );
}

/** Keeps the edited translations in step with the server; renders nothing. */
function TranslationSync() {
  useTranslationSync();
  return null;
}

export function App() {
  useSessionExpiry();
  // The router remounts on a language change so texts read outside React hooks (constants, helpers) refresh too.
  const { language } = useLanguage();
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TranslationSync />
        <TooltipProvider delayDuration={300}>
          <RouterProvider key={language} router={router} />
          <Toaster richColors closeButton position="top-center" />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
