import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Card, EmptyState, ErrorState, Loading, MonthBar, Screen, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useShiftList } from '@/features/shift-entry/api';
import { useBrigades, useIsSandboxed } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { currentYearMonth, formatDateLong, formatDateTime } from '@/lib/dates';
import { formatPacks, formatTons } from '@/lib/format';
import { SHIFT_SHORT } from '@/lib/labels';
import { usePalette } from '@/lib/theme';
import { isCoreBrigade } from '@/lib/types';

const ALL = 0;

/** Entered shift reports of a month; tapping one opens it in the shift form. */
export default function ShiftHistoryScreen() {
  const t = useT();
  const palette = usePalette();
  const router = useRouter();
  const [ym, setYm] = useState(currentYearMonth);
  const [brigade, setBrigade] = useState<number>(ALL);
  const { user, canViewAll } = useAuth();
  const { brigades: allBrigades, byNumber } = useBrigades();
  // Mirrors the server's visibility: a test brigadier sees only their own brigade, core brigadiers the core ones.
  const sandboxed = useIsSandboxed(user);
  const brigades = canViewAll ? allBrigades : sandboxed ? allBrigades.filter((b) => b.number === user.brigade) : allBrigades.filter((b) => b.shown);
  const list = useShiftList(ym.year, ym.month, brigade === ALL ? null : brigade);
  const rows = [...(list.data ?? [])].sort((a, b) => (a.date === b.date ? (a.shift === 'day' ? -1 : 1) : a.date < b.date ? 1 : -1));
  // Totals follow the common report (core brigades); a hidden brigade's own list is all its rows.
  const counted = sandboxed ? rows : rows.filter((r) => isCoreBrigade(r.brigade));
  const totals = counted.reduce((acc, r) => ({ packs: acc.packs + r.packs, tons: acc.tons + r.tons }), { packs: 0, tons: 0 });

  return (
    <Screen onRefresh={() => list.refetch()}>
      <Stack.Screen options={{ title: t('history.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      <Select
        value={brigade}
        options={[{ value: ALL, label: t('history.allBrigades') }, ...brigades.map((b) => ({ value: b.number, label: b.test ? `${b.name} ${t('entry.testTag')}` : b.name }))]}
        onChange={setBrigade}
        label={t('history.filter')}
      />
      {list.isPending ? <Loading /> : null}
      {list.isError && !list.data ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.data && rows.length === 0 ? <EmptyState icon="time-outline" title={t('history.emptyTitle')} hint={t('history.emptyHint')} /> : null}
      {rows.length > 0 ? (
        <Card>
          <AppText variant="label" tone="muted">
            {t('history.total', { count: counted.length })}
          </AppText>
          <AppText variant="heading">
            {formatPacks(totals.packs)} {t('unit.pack')} · {formatTons(totals.tons)} {t('unit.tn')}
          </AppText>
        </Card>
      ) : null}
      {rows.map((s) => (
        <Pressable
          key={`${s.date}-${s.shift}-${s.brigade}`}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/shift', params: { date: s.date, shift: s.shift, brigade: String(s.brigade) } })}
        >
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Ionicons name={s.shift === 'day' ? 'sunny-outline' : 'moon-outline'} size={26} color={palette.primary} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText style={{ fontWeight: '600' }}>{formatDateLong(s.date)}</AppText>
              <AppText variant="caption" tone="muted">
                {SHIFT_SHORT[s.shift]} · {byNumber(s.brigade).name} · {formatPacks(s.packs)} {t('unit.pack')} · {formatTons(s.tons)} {t('unit.tn')}
              </AppText>
              <AppText variant="caption" tone="muted">
                {s.updatedBy} · {formatDateTime(s.updatedAt)}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={20} color={palette.muted} />
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
