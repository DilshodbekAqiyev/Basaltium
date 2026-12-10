import { NavLink } from 'react-router-dom';
import { useAuth } from '@/features/auth/useAuth';
import { useIsSandboxed } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { cn } from '@/lib/utils';
import { navForUser } from './nav';

type Props = {
  onNavigate?: () => void;
};

export function SidebarNav({ onNavigate }: Props) {
  const t = useT();
  const { user } = useAuth();
  const groups = navForUser(user, useIsSandboxed(user));

  return (
    <nav aria-label={t('layout.mainMenu')} className="flex flex-col gap-6">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-sidebar-foreground/45 uppercase">
            {t(group.label)}
          </p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'group flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-foreground/75 transition-colors outline-none',
                      'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                      isActive && 'bg-sidebar-accent text-sidebar-accent-foreground',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn('size-4.5 shrink-0', isActive ? 'text-sidebar-primary' : 'text-sidebar-foreground/55')}
                        aria-hidden
                      />
                      <span className="truncate">{t(label)}</span>
                      {isActive && <span className="ml-auto h-4 w-1 rounded-full bg-sidebar-primary" aria-hidden />}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
