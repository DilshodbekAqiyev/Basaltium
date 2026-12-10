import { LogOut, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useLogout } from '@/features/auth/api';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/labels';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function UserMenu() {
  const t = useT();
  const { user } = useAuth();
  const logout = useLogout();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => navigate('/login', { replace: true }),
      onError: (error) => {
        toast.error(errorMessage(error));
        navigate('/login', { replace: true });
      },
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-1.5 sm:px-2" aria-label={t('layout.userMenu')}>
          <Avatar className="size-7">
            <AvatarFallback className="bg-primary/15 text-xs font-semibold text-foreground">
              {initials(user.fullName || user.username)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-36 truncate text-sm font-medium lg:inline">{user.fullName || user.username}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium text-foreground">{user.fullName || user.username}</div>
          <div className="truncate text-xs text-muted-foreground">@{user.username}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant={user.role === 'superadmin' ? 'default' : 'secondary'}>{ROLE_LABELS[user.role]}</Badge>
            {user.brigade !== null && <BrigadeChip brigade={user.brigade} />}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/profile')}>
          <UserRound /> {t('user.profile')}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={handleLogout} disabled={logout.isPending}>
          <LogOut /> {t('user.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
