import { KeyRound, MoreHorizontal, Pencil, Power, Trash2, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { ROLE_LABELS } from '@/lib/labels';
import type { UserDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useDeleteUser, useUpdateUser, useUsers } from './api';
import { ResetPasswordDialog } from './ResetPasswordDialog';
import { UserDialog } from './UserDialog';

type DialogState =
  | { kind: 'edit'; user: UserDto | null }
  | { kind: 'password'; user: UserDto }
  | { kind: 'delete'; user: UserDto }
  | { kind: 'block'; user: UserDto }
  | null;

const displayName = (u: UserDto): string => u.fullName || u.username;

export default function UsersPage() {
  const { user: me } = useAuth();
  const { data, isLoading, error, refetch } = useUsers();
  const update = useUpdateUser();
  const remove = useDeleteUser();
  const [dialog, setDialog] = useState<DialogState>(null);
  const users = [...(data ?? [])].sort((a, b) => a.role.localeCompare(b.role) * -1 || (a.brigade ?? 0) - (b.brigade ?? 0) || a.username.localeCompare(b.username));

  const toggleActive = (u: UserDto) =>
    update.mutate(
      { id: u.id, patch: { active: !u.active } },
      { onSuccess: () => toast.success(u.active ? 'Foydalanuvchi bloklandi' : 'Foydalanuvchi faollashtirildi'), onError: (e) => toast.error(errorMessage(e)) },
    );

  const confirmDelete = (u: UserDto) => {
    remove.mutate(u.id, { onSuccess: () => toast.success("Foydalanuvchi o'chirildi"), onError: (e) => toast.error(errorMessage(e)) });
    setDialog(null);
  };

  return (
    <div>
      <PageHeader
        title="Foydalanuvchilar"
        description="Tizimga kirish huquqiga ega xodimlar"
        actions={
          <Button size="lg" onClick={() => setDialog({ kind: 'edit', user: null })}>
            <UserPlus /> Foydalanuvchi qo'shish
          </Button>
        }
      />
      {isLoading && <TableSkeleton rows={6} cols={5} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && users.length === 0 && <EmptyState icon={Users} title="Foydalanuvchilar yo'q" />}
      {users.length > 0 && (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Foydalanuvchi</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Brigada</TableHead>
                <TableHead className="hidden md:table-cell">Holati</TableHead>
                <TableHead className="hidden lg:table-cell">Oxirgi kirish</TableHead>
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">Amallar</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => {
                const isMe = u.id === me.id;
                return (
                  <TableRow key={u.id} className={cn(!u.active && 'text-muted-foreground')}>
                    <TableCell className="pl-4">
                      <div className="font-medium">
                        {u.fullName || u.username} {isMe && <span className="text-xs text-muted-foreground">(siz)</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">@{u.username}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={u.role === 'superadmin' ? 'default' : 'secondary'}>{ROLE_LABELS[u.role]}</Badge>
                    </TableCell>
                    <TableCell>{u.brigade !== null ? <BrigadeChip brigade={u.brigade} /> : '—'}</TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant={u.active ? 'outline' : 'destructive'}>{u.active ? 'Faol' : 'Bloklangan'}</Badge>
                    </TableCell>
                    <TableCell className="hidden text-xs lg:table-cell">{formatDateTime(u.lastLoginAt)}</TableCell>
                    <TableCell className="pr-4">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`${u.username}: amallar`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setDialog({ kind: 'edit', user: u })}>
                            <Pencil /> Tahrirlash
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setDialog({ kind: 'password', user: u })}>
                            <KeyRound /> Parolni tiklash
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={isMe} onSelect={() => (u.active ? setDialog({ kind: 'block', user: u }) : toggleActive(u))}>
                            <Power /> {u.active ? 'Bloklash' : 'Faollashtirish'}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" disabled={isMe} onSelect={() => setDialog({ kind: 'delete', user: u })}>
                            <Trash2 /> O'chirish
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      {dialog?.kind === 'edit' && <UserDialog open onOpenChange={(open) => !open && setDialog(null)} user={dialog.user} />}
      {dialog?.kind === 'password' && <ResetPasswordDialog user={dialog.user} onOpenChange={(open) => !open && setDialog(null)} />}
      <ConfirmDialog
        open={dialog?.kind === 'block'}
        onOpenChange={(open) => !open && setDialog(null)}
        title="Foydalanuvchini bloklash"
        description={dialog?.kind === 'block' ? `${displayName(dialog.user)} tizimga kira olmaydi.` : ''}
        confirmLabel="Bloklash"
        isDestructive
        onConfirm={() => {
          if (dialog?.kind === 'block') toggleActive(dialog.user);
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onOpenChange={(open) => !open && setDialog(null)}
        title="Foydalanuvchini o'chirish"
        description={dialog?.kind === 'delete' ? `"${dialog.user.username}" butunlay o'chiriladi. Bu amalni qaytarib bo'lmaydi.` : ''}
        confirmLabel="O'chirish"
        isDestructive
        onConfirm={() => dialog?.kind === 'delete' && confirmDelete(dialog.user)}
      />
    </div>
  );
}
