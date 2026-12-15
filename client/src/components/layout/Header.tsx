import { Menu } from 'lucide-react';
import { useState } from 'react';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { ROLE_LABELS } from '@/lib/labels';
import { CurrentShiftIndicator } from './CurrentShiftIndicator';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';
import { NotificationBell } from './NotificationBell';
import { SidebarNav } from './SidebarNav';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';

export function Header() {
  const t = useT();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur supports-backdrop-filter:bg-background/70 sm:px-6">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon-lg" className="size-11 lg:hidden lg:size-9" aria-label={t('layout.openMenu')}>
            <Menu />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
          <SheetTitle className="sr-only">{t('layout.menu')}</SheetTitle>
          <SheetDescription className="sr-only">{t('layout.pageList')}</SheetDescription>
          <div className="flex h-14 items-center border-b border-sidebar-border px-4">
            <Logo />
          </div>
          <div className="overflow-y-auto p-3">
            <SidebarNav onNavigate={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
      <div className="lg:hidden">
        <Logo showText={false} />
      </div>

      <div className="hidden items-center gap-1.5 sm:flex">
        <Badge variant={user.role === 'superadmin' ? 'default' : 'secondary'}>{ROLE_LABELS[user.role]}</Badge>
        {user.brigade !== null && <BrigadeChip brigade={user.brigade} />}
      </div>

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <CurrentShiftIndicator />
        <NotificationBell />
        <LanguageSwitcher />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
