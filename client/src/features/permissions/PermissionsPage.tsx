import { RotateCcw, Save, ShieldCheck, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, TableSkeleton } from '@/components/common/States';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/labels';
import type { Grants, PermissionGridDto, PermissionUserRow, Role } from '@/lib/types';
import { usePermissionGrid, useResetRolePermissions, useSaveRolePermissions, useSaveUserPermissions } from './api';
import { PermissionGrid } from './PermissionGrid';
import { defaultGrantsOf, differingKeys, diffGrants } from './grants';

export default function PermissionsPage() {
  const t = useT();
  const { data, isLoading, error, refetch } = usePermissionGrid();

  return (
    <div>
      <PageHeader title={t('perm.title')} description={t('perm.description')} />
      {isLoading && <TableSkeleton rows={8} />}
      {error && !data && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <Tabs defaultValue="roles">
          <TabsList>
            <TabsTrigger value="roles">{t('perm.tabRoles')}</TabsTrigger>
            <TabsTrigger value="users">{t('perm.tabUsers')}</TabsTrigger>
          </TabsList>
          <TabsContent value="roles" className="mt-4">
            <RolesTab grid={data} />
          </TabsContent>
          <TabsContent value="users" className="mt-4">
            <UsersTab grid={data} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function RolesTab({ grid }: { grid: PermissionGridDto }) {
  const t = useT();
  const [role, setRole] = useState<Role>(grid.roles[0]?.role ?? 'brigadier');
  const [drafts, setDrafts] = useState<Partial<Record<Role, Grants>>>({});
  const save = useSaveRolePermissions();
  const reset = useResetRolePermissions();

  const current = grid.roles.find((r) => r.role === role);
  const saved = current?.grants ?? {};
  const draft = drafts[role] ?? saved;
  const defaults = useMemo(() => defaultGrantsOf(role, grid.permissions), [role, grid.permissions]);
  const dirty = differingKeys(draft, saved, grid.permissions).length > 0;

  const clearDraft = () => setDrafts(({ [role]: _dropped, ...rest }) => rest);

  const onSave = () =>
    save.mutate(
      // Only what differs from the defaults is stored, so a permission added later keeps following its default.
      { role, grants: diffGrants(draft, defaults, grid.permissions) },
      { onSuccess: () => { clearDraft(); toast.success(t('perm.saved')); }, onError: (e) => toast.error(errorMessage(e)) },
    );

  const onReset = () =>
    reset.mutate(role, { onSuccess: () => { clearDraft(); toast.success(t('perm.resetRoleDone')); }, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={role} onValueChange={(v) => setRole(v as Role)}>
          <SelectTrigger className="w-64" aria-label={t('perm.role')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {grid.roles.map((r) => (
              <SelectItem key={r.role} value={r.role}>
                {ROLE_LABELS[r.role]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant={current?.customized ? 'default' : 'secondary'}>{current?.customized ? t('perm.customized') : t('perm.isDefault')}</Badge>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {dirty && <span className="text-sm text-amber-700 dark:text-amber-400">{t('perm.unsaved')}</span>}
          {dirty && (
            <Button variant="outline" onClick={clearDraft}>
              <Undo2 /> {t('perm.discard')}
            </Button>
          )}
          <Button variant="outline" onClick={onReset} disabled={!current?.customized || reset.isPending}>
            <RotateCcw /> {t('perm.resetRole')}
          </Button>
          <Button onClick={onSave} disabled={!dirty || save.isPending}>
            <Save /> {t('perm.save')}
          </Button>
        </div>
      </div>
      <Alert>
        <ShieldCheck />
        <AlertDescription>{t('perm.roleHint')} {t('perm.adminLocked')}</AlertDescription>
      </Alert>
      <Card className="overflow-x-auto p-0">
        <PermissionGrid
          groups={grid.groups}
          defs={grid.permissions}
          value={draft}
          base={defaults}
          baseLabel={t('perm.differs')}
          onChange={(next) => setDrafts((d) => ({ ...d, [role]: next }))}
        />
      </Card>
    </div>
  );
}

function UsersTab({ grid }: { grid: PermissionGridDto }) {
  const t = useT();
  const users = grid.users.filter((u) => u.role !== 'superadmin');
  const [userId, setUserId] = useState<string>(users[0]?.id ?? '');
  const [drafts, setDrafts] = useState<Record<string, Grants>>({});
  const save = useSaveUserPermissions();

  const user: PermissionUserRow | undefined = users.find((u) => u.id === userId);
  if (!user) return <p className="text-sm text-muted-foreground">{t('perm.noUsers')}</p>;

  const roleGrants = grid.roles.find((r) => r.role === user.role)?.grants ?? {};
  const draft = drafts[user.id] ?? user.effective;
  const dirty = differingKeys(draft, user.effective, grid.permissions).length > 0;
  const overrides = differingKeys(draft, roleGrants, grid.permissions).length;
  const clearDraft = () => setDrafts(({ [user.id]: _dropped, ...rest }) => rest);

  const submit = (grants: Grants | null) =>
    save.mutate(
      { id: user.id, grants },
      { onSuccess: () => { clearDraft(); toast.success(t('perm.saved')); }, onError: (e) => toast.error(errorMessage(e)) },
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={user.id} onValueChange={setUserId}>
          <SelectTrigger className="w-80" aria-label={t('perm.user')}>
            <SelectValue placeholder={t('perm.pickUser')} />
          </SelectTrigger>
          <SelectContent>
            {users.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.fullName || u.username} · {ROLE_LABELS[u.role]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant={overrides > 0 ? 'default' : 'secondary'}>{t('perm.userOverrides', { n: overrides })}</Badge>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {dirty && <span className="text-sm text-amber-700 dark:text-amber-400">{t('perm.unsaved')}</span>}
          {dirty && (
            <Button variant="outline" onClick={clearDraft}>
              <Undo2 /> {t('perm.discard')}
            </Button>
          )}
          <Button variant="outline" onClick={() => submit(null)} disabled={Object.keys(user.overrides).length === 0 || save.isPending}>
            <RotateCcw /> {t('perm.resetUser')}
          </Button>
          <Button onClick={() => submit(draft)} disabled={!dirty || save.isPending}>
            <Save /> {t('perm.save')}
          </Button>
        </div>
      </div>
      <Alert>
        <ShieldCheck />
        <AlertDescription>{t('perm.userHint')}</AlertDescription>
      </Alert>
      <Card className="overflow-x-auto p-0">
        <PermissionGrid
          groups={grid.groups}
          defs={grid.permissions}
          value={draft}
          base={roleGrants}
          baseLabel={t('perm.differsFromRole')}
          onChange={(next) => setDrafts((d) => ({ ...d, [user.id]: next }))}
        />
      </Card>
    </div>
  );
}
