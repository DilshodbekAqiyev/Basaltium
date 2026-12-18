import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, DayBar, EmptyState, ErrorState, Loading, Notice, Screen, Segmented, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useShiftReport, type ShiftRef } from '@/features/shift-entry/api';
import { ShiftForm } from '@/features/shift-entry/ShiftForm';
import { useBrigades, useCatalog, useCurrentShift } from '@/hooks/useReference';
import { hasMessage, translateKey, useT } from '@/i18n/store';
import { formatDateTime } from '@/lib/dates';
import { SHIFT_SHORT } from '@/lib/labels';
import { flushOfflineQueue, usePendingReports } from '@/lib/offlineQueue';
import { isCoreBrigade, type Shift } from '@/lib/types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Shift report: pick the day, shift and brigade (a brigadier is pinned to their own), then enter the figures. */
export default function ShiftEntryScreen() {
  const t = useT();
  const { user, canViewAll } = useAuth();
  const params = useLocalSearchParams<{ date?: string; shift?: string; brigade?: string }>();
  const current = useCurrentShift();
  const { brigades, byNumber } = useBrigades();
  const [picked, setPicked] = useState<Partial<ShiftRef>>({});

  const date = picked.date ?? (params.date && DATE_RE.test(params.date) ? params.date : current.data?.date);
  const shift: Shift | undefined = picked.shift ?? (params.shift === 'day' || params.shift === 'night' ? params.shift : current.data?.shift);
  const paramBrigade = Number(params.brigade);
  const brigade = canViewAll ? (picked.brigade ?? (Number.isInteger(paramBrigade) && paramBrigade > 0 ? paramBrigade : (current.data?.brigade ?? 1))) : user.brigade;
  const ref: ShiftRef | null = date && shift && brigade ? { date, shift, brigade } : null;

  const catalog = useCatalog();
  const report = useShiftReport(ref);
  const queryClient = useQueryClient();
  const pending = usePendingReports(user.id);

  if (!canViewAll && user.brigade === null) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t('nav.shift') }} />
        <EmptyState icon="people-outline" title={t('entry.noBrigade')} hint={t('entry.noBrigadeHint')} />
      </Screen>
    );
  }

  const selectors = ref ? (
    <View style={{ gap: 12 }}>
      <DayBar value={ref.date} onChange={(d) => setPicked((p) => ({ ...p, date: d }))} />
      <Segmented
        value={ref.shift}
        options={[
          { value: 'day', label: SHIFT_SHORT.day },
          { value: 'night', label: SHIFT_SHORT.night },
        ]}
        onChange={(s) => setPicked((p) => ({ ...p, shift: s }))}
      />
      {canViewAll ? (
        <Select
          label={t('entry.brigade')}
          value={ref.brigade}
          options={brigades.filter((b) => b.active || b.number === ref.brigade).map((b) => ({ value: b.number, label: b.test ? `${b.name} ${t('entry.testTag')}` : b.name }))}
          onChange={(b) => setPicked((p) => ({ ...p, brigade: b }))}
        />
      ) : (
        <AppText variant="label" tone="muted">
          {t('entry.brigade')}: {byNumber(ref.brigade).name}
        </AppText>
      )}
    </View>
  ) : null;

  // Answers kept on the phone still open the form while the connection is down (the refresh error is then ignored).
  const error = (catalog.data ? null : catalog.error) ?? (report.data ? null : report.error);
  const loading = !error && (current.isLoading || catalog.isLoading || report.isLoading || !ref);

  if (error || loading || !report.data || !catalog.data) {
    return (
      <Screen onRefresh={() => Promise.all([report.refetch(), catalog.refetch()])}>
        <Stack.Screen options={{ title: t('nav.shift') }} />
        {selectors}
        {loading ? <Loading /> : null}
        {error ? <ErrorState error={error} onRetry={() => void Promise.all([catalog.refetch(), report.refetch()])} /> : null}
      </Screen>
    );
  }

  const data = report.data;
  const raws = catalog.data.raws.filter((r) => r.active);
  // Test-only grades belong to test-brigade shifts; the server refuses them on core shifts.
  const isTestShift = !isCoreBrigade(data.brigade);
  const products = catalog.data.products.filter((p) => p.active && (isTestShift || !p.testOnly));

  const status = (
    <View style={{ gap: 10 }}>
      {selectors}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {data.scheduledBrigade ? <Badge label={`${t('entry.scheduled')} ${byNumber(data.scheduledBrigade).name}`} /> : null}
        {data.locked ? <Badge tone="warning" label={t('report.locked')} /> : null}
      </View>
      <AppText variant="caption" tone="muted">
        {data.updatedAt
          ? data.updatedBy
            ? t('entry.lastChangeBy', { time: formatDateTime(data.updatedAt), user: data.updatedBy })
            : t('entry.lastChange', { time: formatDateTime(data.updatedAt) })
          : t('entry.notEntered')}
      </AppText>
      {pending > 0 ? (
        <View style={{ gap: 8 }}>
          <Notice tone="warning">{t('offline.pending', { count: pending })}</Notice>
          <Button kind="secondary" icon="cloud-upload-outline" label={t('offline.sendNow')} onPress={() => void flushOfflineQueue(queryClient, user.id)} />
        </View>
      ) : null}
      {!data.canEdit ? (
        <Notice tone="warning">
          {`${t('entry.readOnly')}: ${data.reasonKey && hasMessage(data.reasonKey) ? translateKey(data.reasonKey, data.reasonParams ?? undefined) : (data.reason ?? t('entry.noEditRight'))}`}
        </Notice>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: t('nav.shift') }} />
      <ShiftForm
        key={`${data.date}|${data.shift}|${data.brigade}`}
        report={data}
        raws={raws}
        products={products}
        header={status}
        onRefresh={() => Promise.all([report.refetch(), catalog.refetch()])}
      />
    </>
  );
}
