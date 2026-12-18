import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/features/auth/useAuth';
import { useMarkNotificationsRead, useNotifications } from '@/features/notifications/api';
import { useT } from '@/i18n/store';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';

const MAX_BADGE = 99;

/** The administrator's bell: changes other people made, newest first. Nothing is rendered for the other roles. */
export function NotificationBell() {
  const t = useT();
  const { can } = useAuth();
  const isAdmin = can('notifications', 'read');
  const notifications = useNotifications(isAdmin);
  const markRead = useMarkNotificationsRead();
  if (!isAdmin) return null;

  const unread = notifications.data?.unread ?? 0;
  const items = notifications.data?.items ?? [];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={t('notifications.title')}>
          <Bell />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white">
              {unread > MAX_BADGE ? `${MAX_BADGE}+` : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1.5rem)] p-0">
        <PopoverHeader className="border-b p-3">
          <PopoverTitle>{t('notifications.title')}</PopoverTitle>
          <PopoverDescription>{unread > 0 ? t('notifications.unread', { count: unread }) : t('notifications.description')}</PopoverDescription>
        </PopoverHeader>
        <div className="max-h-96 overflow-y-auto">
          {items.length === 0 ? (
            <p className="p-6 text-center text-muted-foreground">{t('notifications.empty')}</p>
          ) : (
            <ul className="divide-y">
              {items.map((item) => (
                <li key={item.id} className={cn('flex gap-2 px-3 py-2.5', !item.read && 'bg-primary/5')}>
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', item.read ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{item.title}</p>
                    {item.body && <p className="break-words text-muted-foreground">{item.body}</p>}
                    <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {unread > 0 && (
          <div className="border-t p-2">
            <Button variant="ghost" size="sm" className="w-full" disabled={markRead.isPending} onClick={() => markRead.mutate(undefined)}>
              {t('notifications.markAll')}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
