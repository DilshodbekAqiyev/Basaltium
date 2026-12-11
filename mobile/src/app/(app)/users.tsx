import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, Field, Loading, Screen, Select, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useCreateUser, useDeleteUser, useUpdateUser, useUsers } from '@/features/users/api';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { formatDateTime } from '@/lib/dates';
import { ROLE_LABELS } from '@/lib/labels';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import type { Role, UserDto } from '@/lib/types';

const MIN_PASSWORD = 6;
const NO_BRIGADE = 0;
const ROLES = Object.keys(ROLE_LABELS) as Role[];

type DialogState = { kind: 'edit'; user: UserDto | null } | { kind: 'password'; user: UserDto } | null;

const displayName = (u: UserDto): string => u.fullName || u.username;

/** Accounts of the system (superadmin): add, edit, reset a password, block, delete. */
export default function UsersScreen() {
  const t = useT();
  const palette = usePalette();
  const { user: me } = useAuth();
  const users = useUsers();
  const update = useUpdateUser();
  const remove = useDeleteUser();
  const [dialog, setDialog] = useState<DialogState>(null);
  const list = [...(users.data ?? [])].sort((a, b) => a.role.localeCompare(b.role) * -1 || (a.brigade ?? 0) - (b.brigade ?? 0) || a.username.localeCompare(b.username));

  const toggleActive = (u: UserDto) =>
    update.mutate(
      { id: u.id, patch: { active: !u.active } },
      { onSuccess: () => toast.success(u.active ? t('usr.blockedToast') : t('usr.activatedToast')), onError: (e) => toast.error(errorMessage(e)) },
    );

  const askBlock = (u: UserDto) =>
    u.active
      ? confirmAction({ title: t('usr.blockTitle'), message: t('usr.blockDescription', { name: displayName(u) }), confirmLabel: t('usr.block'), onConfirm: () => toggleActive(u) })
      : toggleActive(u);

  const askDelete = (u: UserDto) =>
    confirmAction({
      title: t('usr.deleteTitle'),
      message: t('usr.deleteDescription', { username: u.username }),
      confirmLabel: t('act.delete'),
      onConfirm: () => remove.mutate(u.id, { onSuccess: () => toast.success(t('usr.deletedToast')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  return (
    <Screen onRefresh={() => users.refetch()}>
      <Stack.Screen options={{ title: t('usr.title') }} />
      <Button icon="person-add-outline" label={t('usr.add')} onPress={() => setDialog({ kind: 'edit', user: null })} block />
      {users.isPending ? <Loading /> : null}
      {users.isError && !users.data ? <ErrorState error={users.error} onRetry={() => void users.refetch()} /> : null}
      {users.data && list.length === 0 ? <EmptyState icon="people-outline" title={t('usr.empty')} /> : null}
      {list.map((u) => {
        const isMe = u.id === me.id;
        return (
          <Card key={u.id} style={[{ gap: 8 }, !u.active && { opacity: 0.6 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontWeight: '600' }}>
                  {displayName(u)} {isMe ? <AppText variant="caption" tone="muted">{t('usr.you')}</AppText> : null}
                </AppText>
                <AppText variant="caption" tone="muted">
                  @{u.username} · {formatDateTime(u.lastLoginAt)}
                </AppText>
              </View>
              <Badge tone={u.active ? 'success' : 'danger'} label={u.active ? t('usr.active') : t('usr.blocked')} />
            </View>
            <AppText variant="caption">
              {ROLE_LABELS[u.role]}
              {u.brigade !== null ? ` · ${t('usr.brigade')} ${u.brigade}` : ''}
            </AppText>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Action icon="create-outline" label={t('act.edit')} onPress={() => setDialog({ kind: 'edit', user: u })} />
              <Action icon="key-outline" label={t('usr.resetPassword')} onPress={() => setDialog({ kind: 'password', user: u })} />
              {!isMe ? <Action icon="power-outline" label={u.active ? t('usr.block') : t('usr.activate')} onPress={() => askBlock(u)} /> : null}
              {!isMe ? <Action icon="trash-outline" label={t('act.delete')} danger onPress={() => askDelete(u)} /> : null}
            </View>
          </Card>
        );
      })}
      {dialog?.kind === 'edit' ? <UserSheet user={dialog.user} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'password' ? <PasswordSheet user={dialog.user} onClose={() => setDialog(null)} /> : null}
    </Screen>
  );

  function Action({ icon, label, onPress, danger = false }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean }) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 48, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.secondary }}>
        <Ionicons name={icon} size={22} color={danger ? palette.danger : palette.text} />
      </Pressable>
    );
  }
}

function UserSheet({ user, onClose }: { user: UserDto | null; onClose: () => void }) {
  const t = useT();
  const [username, setUsername] = useState(user?.username ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'brigadier');
  const [brigade, setBrigade] = useState<number>(user?.brigade ?? NO_BRIGADE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { brigades: all } = useBrigades();
  // New assignments go to active brigades; the user's current one stays listed even if deactivated.
  const brigades = all.filter((b) => b.active || b.number === user?.brigade);
  const create = useCreateUser();
  const update = useUpdateUser();

  const submit = () => {
    const next: Record<string, string> = {};
    const effectiveBrigade = role === 'brigadier' && brigade !== NO_BRIGADE ? brigade : null;
    if (fullName.trim().length < 2) next.fullName = t('usr.err.fullName');
    if (role === 'brigadier' && effectiveBrigade === null) next.brigade = t('usr.err.brigadierBrigade');
    if (!user) {
      if (username.trim().length < 3) next.username = t('usr.err.minLogin');
      else if (!/^[a-zA-Z0-9._-]+$/.test(username.trim())) next.username = t('usr.err.loginChars');
      if (password.length < MIN_PASSWORD) next.password = t('usr.minChars', { min: MIN_PASSWORD });
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const options = {
      onSuccess: () => {
        toast.success(user ? t('usr.dlg.updated') : t('usr.dlg.created'));
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (user) update.mutate({ id: user.id, patch: { fullName: fullName.trim(), role, brigade: effectiveBrigade } }, options);
    else create.mutate({ username: username.trim(), fullName: fullName.trim(), password, role, brigade: effectiveBrigade }, options);
  };

  return (
    <Sheet
      visible
      title={user ? t('usr.dlg.titleEdit') : t('usr.dlg.titleNew')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <Field label={t('usr.dlg.login')} value={username} onChangeText={setUsername} editable={!user} autoCapitalize="none" error={errors.username} />
      <Field label={t('usr.dlg.fullName')} value={fullName} onChangeText={setFullName} error={errors.fullName} />
      {!user ? <Field label={t('usr.dlg.password')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" error={errors.password} /> : null}
      <Select label={t('usr.role')} value={role} options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} onChange={setRole} />
      {role === 'brigadier' ? (
        <View style={{ gap: 4 }}>
          <Select
            label={t('usr.brigade')}
            value={brigade}
            options={[{ value: NO_BRIGADE, label: '—' }, ...brigades.map((b) => ({ value: b.number, label: b.test ? t('usr.dlg.testBrigade', { name: b.name }) : b.name }))]}
            onChange={setBrigade}
          />
          {errors.brigade ? (
            <AppText variant="caption" tone="danger">
              {errors.brigade}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function PasswordSheet({ user, onClose }: { user: UserDto; onClose: () => void }) {
  const t = useT();
  const [password, setPassword] = useState('');
  const update = useUpdateUser();
  const tooShort = password.length < MIN_PASSWORD;

  const submit = () => {
    if (tooShort) return;
    update.mutate(
      { id: user.id, patch: { password } },
      {
        onSuccess: () => {
          toast.success(t('usr.reset.done', { username: user.username }));
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Sheet
      visible
      title={t('usr.reset.title')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} disabled={tooShort} loading={update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('usr.reset.description', { name: displayName(user) })}</AppText>
      <Field label={t('usr.reset.newPassword')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
    </Sheet>
  );
}
