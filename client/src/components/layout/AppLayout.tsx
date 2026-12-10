import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { PageSkeleton } from '@/components/common/States';
import { useT } from '@/i18n/store';
import { nowParts } from '@/lib/dates';
import { Header } from './Header';
import { Logo } from './Logo';
import { SidebarNav } from './SidebarNav';

const BUILD_YEAR = nowParts().year;

export function AppLayout() {
  const t = useT();
  return (
    <div className="min-h-svh bg-background">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('layout.skip')}
      </a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <Logo />
        </div>
        <div className="flex-1 overflow-y-auto p-3 scrollbar-thin">
          <SidebarNav />
        </div>
        <div className="border-t border-sidebar-border px-4 py-3 text-[11px] text-sidebar-foreground/45">
          © {BUILD_YEAR} Basaltium
        </div>
      </aside>
      <div className="lg:pl-64">
        <Header />
        <main id="main" className="mx-auto w-full max-w-[1600px] px-3 py-5 sm:px-6 sm:py-6">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
