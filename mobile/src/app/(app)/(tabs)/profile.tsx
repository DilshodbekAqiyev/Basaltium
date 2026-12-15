import { useState } from 'react';
import { Alert, View } from 'react-native';
import { AppText, Badge, Button, Card, Field, Notice, Row, Screen, Select, SectionTitle } from '@/components/ui';
import { useChangePassword, useLogout } from '@/features/auth/api';
import { unregisterFromPush } from '@/lib/push';
import { useAuth } from '@/features/auth/useAuth';
import { LANGUAGE_NAMES, LANGUAGES, setLanguage, useLanguage, useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { ROLE_LABELS } from '@/lib/labels';

const MIN_PASSWORD = 6;

export default function ProfileScreen() {
  const t = useT();
  const { user } = useAuth();
  const language = useLanguage();
  const logout = useLogout();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);

  const tooShort = next.length > 0 && next.length < MIN_PASSWORD;
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = current.length > 0 && next.length >= MIN_PASSWORD && next === confirm;

  const submit = () => {
    setDone(false);
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
          setConfirm('');
          setDone(true);
        },
      },
    );
  };

  const confirmLogout = () => {
    Alert.alert(t('user.logout'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('user.logout'), style: 'destructive', onPress: () => void unregisterFromPush().finally(() => logout.mutate()) },
    ]);
  };

  return (
    <Screen>
      <Card style={{ gap: 6 }}>
        <AppText variant="title">{user.fullName}</AppText>
        <AppText tone="muted">@{user.username}</AppText>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <Badge label={ROLE_LABELS[user.role]} tone="primary" />
          {user.brigade ? <Badge label={`${t('profile.brigade')} ${user.brigade}`} /> : null}
        </View>
      </Card>

      <Card>
        <Row label={t('profile.lastLogin')} value={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : '—'} />
        <Row label={t('profile.created')} value={formatDateTime(user.createdAt)} last />
      </Card>

      <Select
        label={t('lang.label')}
        value={language}
        options={LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
        onChange={setLanguage}
      />

      <SectionTitle>{t('profile.password.title')}</SectionTitle>
      <Card style={{ gap: 14 }}>
        <AppText tone="muted" variant="caption">
          {t('profile.password.hint', { min: MIN_PASSWORD })}
        </AppText>
        <Field label={t('profile.password.current')} value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
        <Field
          label={t('profile.password.new')}
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          error={tooShort ? t('profile.password.tooShort', { min: MIN_PASSWORD }) : null}
        />
        <Field
          label={t('profile.password.confirm')}
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          autoCapitalize="none"
          error={mismatch ? t('profile.password.mismatch') : null}
        />
        {change.isError ? <Notice>{errorMessage(change.error)}</Notice> : null}
        {done ? <Notice tone="success">{t('profile.password.changed')}</Notice> : null}
        <Button label={t('profile.password.save')} onPress={submit} disabled={!canSubmit} loading={change.isPending} block />
      </Card>

      <Button kind="secondary" icon="log-out-outline" label={t('user.logout')} onPress={confirmLogout} loading={logout.isPending} block />
    </Screen>
  );
}
