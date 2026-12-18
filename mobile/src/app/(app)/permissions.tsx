import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, ErrorState, Loading, Notice, Screen, SearchBox, SectionTitle, Segmented, Select } from '@/components/ui';
import { defaultGrantsOf, differingKeys, diffGrants, permLabel, sameActions, withAction } from '@/features/permissions/grants';
import { usePermissionGrid, useResetRolePermissions, useSaveRolePermissions, useSaveUserPermissions } from '@/features/permissions/api';
import { useLanguage, useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/labels';
import { includesText, toNeedle } from '@/lib/search';
import { radius, usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { PERM_ACTIONS, type Grants, type PermAction, type PermissionDef, type PermissionGridDto, type Role } from '@/lib/types';

type Tab = 'roles' | 'users';

/** Who may open and change what: the permission grid per role and per person (superadmin). */
export default function PermissionsScreen() {
  const t = useT();
  const grid = usePermissionGrid();
  const [tab, setTab] = useState<Tab>('roles');
  return (
    <Screen onRefresh={() => grid.refetch()}>
      <Stack.Screen options={{ title: t('perm.title') }} />
      <Segmented value={tab} onChange={setTab} options={[{ value: 'roles', label: t('perm.tabRoles') }, { value: 'users', label: t('perm.tabUsers') }]} />
      {grid.isPending ? <Loading /> : null}
      {grid.isError && !grid.data ? <ErrorState error={grid.error} onRetry={() => void grid.refetch()} /> : null}
      {grid.data && tab === 'roles' ? <RolesPanel grid={grid.data} /> : null}
      {grid.data && tab === 'users' ? <UsersPanel grid={grid.data} /> : null}
    </Screen>
  );
}

function RolesPanel({ grid }: { grid: PermissionGridDto }) {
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
    <>
      <Select label={t('perm.role')} value={role} options={grid.roles.map((r) => ({ value: r.role, label: ROLE_LABELS[r.role] }))} onChange={setRole} />
      <View style={{ flexDirection: 'row' }}>
        <Badge tone={current?.customized ? 'primary' : 'muted'} label={current?.customized ? t('perm.customized') : t('perm.isDefault')} />
      </View>
      <Notice tone="warning">{`${t('perm.roleHint')} ${t('perm.adminLocked')}`}</Notice>
      <Actions dirty={dirty} saving={save.isPending} onSave={onSave} onDiscard={clearDraft} extra={<Button kind="secondary" icon="refresh-outline" label={t('perm.resetRole')} onPress={onReset} disabled={!current?.customized || reset.isPending} block />} />
      <Grid grid={grid} value={draft} base={defaults} baseLabel={t('perm.differs')} onChange={(next) => setDrafts((d) => ({ ...d, [role]: next }))} />
    </>
  );
}

function UsersPanel({ grid }: { grid: PermissionGridDto }) {
  const t = useT();
  const users = grid.users.filter((u) => u.role !== 'superadmin');
  const [userId, setUserId] = useState<string>(users[0]?.id ?? '');
  const [drafts, setDrafts] = useState<Record<string, Grants>>({});
  const save = useSaveUserPermissions();
  const user = users.find((u) => u.id === userId);
  if (!user) return <Notice tone="warning">{t('perm.noUsers')}</Notice>;

  const roleGrants = grid.roles.find((r) => r.role === user.role)?.grants ?? {};
  const draft = drafts[user.id] ?? user.effective;
  const dirty = differingKeys(draft, user.effective, grid.permissions).length > 0;
  const overrides = differingKeys(draft, roleGrants, grid.permissions).length;
  const clearDraft = () => setDrafts(({ [user.id]: _dropped, ...rest }) => rest);
  const submit = (grants: Grants | null) =>
    save.mutate({ id: user.id, grants }, { onSuccess: () => { clearDraft(); toast.success(t('perm.saved')); }, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <>
      <Select label={t('perm.user')} value={user.id} placeholder={t('perm.pickUser')} options={users.map((u) => ({ value: u.id, label: `${u.fullName || u.username} · ${ROLE_LABELS[u.role]}` }))} onChange={setUserId} />
      <View style={{ flexDirection: 'row' }}>
        <Badge tone={overrides > 0 ? 'primary' : 'muted'} label={t('perm.userOverrides', { n: overrides })} />
      </View>
      <Notice tone="warning">{t('perm.userHint')}</Notice>
      <Actions
        dirty={dirty}
        saving={save.isPending}
        onSave={() => submit(draft)}
        onDiscard={clearDraft}
        extra={<Button kind="secondary" icon="refresh-outline" label={t('perm.resetUser')} onPress={() => submit(null)} disabled={Object.keys(user.overrides).length === 0 || save.isPending} block />}
      />
      <Grid grid={grid} value={draft} base={roleGrants} baseLabel={t('perm.differsFromRole')} onChange={(next) => setDrafts((d) => ({ ...d, [user.id]: next }))} />
    </>
  );
}

function Actions({ dirty, saving, onSave, onDiscard, extra }: { dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void; extra: React.ReactNode }) {
  const t = useT();
  return (
    <View style={{ gap: 8 }}>
      {dirty ? <AppText variant="caption" tone="muted">{t('perm.unsaved')}</AppText> : null}
      <Button icon="save-outline" label={t('perm.save')} onPress={onSave} disabled={!dirty} loading={saving} block />
      {dirty ? <Button kind="secondary" icon="arrow-undo-outline" label={t('perm.discard')} onPress={onDiscard} block /> : null}
      {extra}
    </View>
  );
}

interface GridProps {
  grid: PermissionGridDto;
  value: Grants;
  base: Grants;
  baseLabel: string;
  onChange: (next: Grants) => void;
}

function Grid({ grid, value, base, baseLabel, onChange }: GridProps) {
  const t = useT();
  const language = useLanguage();
  const [query, setQuery] = useState('');
  const needle = toNeedle(query);
  // The search matches a permission's name, its key or the name of its section.
  const groupLabel = new Map(grid.groups.map((g) => [g.id, permLabel(g.label, language)]));
  const matches = (d: PermissionDef): boolean =>
    needle === '' || includesText(permLabel(d.label, language), needle) || includesText(d.key, needle) || includesText(groupLabel.get(d.group) ?? '', needle);
  const none = !grid.permissions.some(matches);
  return (
    <>
      <SearchBox value={query} onChangeText={setQuery} placeholder={t('perm.search')} />
      {none ? <AppText variant="caption">{t('perm.noMatch')}</AppText> : null}
      {grid.groups.map((group) => {
        const rows = grid.permissions.filter((d) => d.group === group.id && matches(d));
        if (rows.length === 0) return null;
        return (
          <View key={group.id} style={{ gap: 8 }}>
            <SectionTitle>{permLabel(group.label, language)}</SectionTitle>
            {rows.map((def) => (
              <PermissionRow key={def.key} def={def} granted={value[def.key] ?? []} differs={!sameActions(value[def.key], base[def.key])} baseLabel={baseLabel} onToggle={(action, on) => onChange(withAction(value, def.key, action, on))} />
            ))}
          </View>
        );
      })}
    </>
  );
}

function PermissionRow({ def, granted, differs, baseLabel, onToggle }: { def: PermissionDef; granted: readonly PermAction[]; differs: boolean; baseLabel: string; onToggle: (action: PermAction, on: boolean) => void }) {
  const t = useT();
  const language = useLanguage();
  const palette = usePalette();
  return (
    <Card style={[{ gap: 8 }, differs && { borderColor: palette.warning }]}>
      <AppText style={{ fontWeight: '600' }}>{permLabel(def.label, language)}</AppText>
      {differs ? <AppText variant="caption" style={{ color: palette.warning }}>{baseLabel}</AppText> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {PERM_ACTIONS.filter((a) => def.actions.includes(a)).map((action) => {
          const on = granted.includes(action);
          return (
            <Pressable
              key={action}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => onToggle(action, !on)}
              style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: on ? palette.primary : palette.border, backgroundColor: on ? palette.primary : palette.card }}
            >
              <AppText variant="label" style={{ color: on ? palette.onPrimary : palette.text }}>{t(`perm.action.${action}` as const)}</AppText>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
