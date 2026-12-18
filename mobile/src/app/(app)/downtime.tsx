import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, Field, Loading, MonthBar, Row, Screen, SectionTitle, Select, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { DOWNTIME_REASONS, useCreateDowntime, useDeleteDowntime, useDowntime, type DowntimeReason } from '@/features/operations/api';
import { ShiftBrigadeFields, type ShiftBrigadeValue } from '@/features/operations/ShiftBrigadeFields';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { isValidDecimalInput } from '@/lib/format';
import { SHIFT_SHORT } from '@/lib/labels';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';

const MAX_MINUTES = 720;

/** The month's downtime: when and why a brigade's line stood still, with totals by reason and brigade. */
export default function DowntimeScreen() {
  const t = useT();
  const palette = usePalette();
  const { can } = useAuth();
  const { byNumber } = useBrigades();
  const [ym, setYm] = useState(currentYearMonth);
  const [adding, setAdding] = useState(false);
  const downtime = useDowntime(ym.year, ym.month);
  const remove = useDeleteDowntime();
  const data = downtime.data;
  const hours = (minutes: number) => t('down.totalValue', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });

  const askDelete = (id: string) =>
    confirmAction({
      title: t('ops.deleteTitle'),
      message: t('ops.deleteDescription'),
      confirmLabel: t('act.delete'),
      onConfirm: () => remove.mutate(id, { onSuccess: () => toast.success(t('ops.deleted')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  return (
    <Screen onRefresh={() => downtime.refetch()}>
      <Stack.Screen options={{ title: t('down.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      {can('downtime', 'create') ? <Button icon="add" label={t('ops.add')} onPress={() => setAdding(true)} block /> : null}
      {downtime.isPending ? <Loading /> : null}
      {downtime.isError && !data ? <ErrorState error={downtime.error} onRetry={() => void downtime.refetch()} /> : null}
      {data ? (
        <>
          <Card>
            <Row label={t('ops.total')} value={hours(data.totalMinutes)} tone="primary" last={data.byReason.length === 0 && data.byBrigade.length === 0} />
            {data.byReason.map((r) => (
              <Row key={r.reason} label={t(`down.reason.${r.reason}`)} value={hours(r.minutes)} />
            ))}
            {data.byBrigade.map((b, index) => (
              <Row key={b.brigade} label={byNumber(b.brigade).name} value={hours(b.minutes)} last={index === data.byBrigade.length - 1} />
            ))}
          </Card>
          <SectionTitle>{t('down.title')}</SectionTitle>
          {data.items.length === 0 ? <EmptyState icon="pause-circle-outline" title={t('ops.empty')} /> : null}
          {data.items.map((row) => (
            <Card key={row.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Badge label={t(`down.reason.${row.reason}`)} />
                <AppText style={{ flex: 1, fontWeight: '600' }}>{t('down.totalValue', { hours: Math.floor(row.minutes / 60), minutes: row.minutes % 60 })}</AppText>
                {can('downtime', 'delete') ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={t('act.delete')} hitSlop={10} onPress={() => askDelete(row.id)}>
                    <Ionicons name="trash-outline" size={22} color={palette.danger} />
                  </Pressable>
                ) : null}
              </View>
              <AppText variant="caption" tone="muted">
                {formatDateShort(row.date)} · {SHIFT_SHORT[row.shift]} · {byNumber(row.brigade).name} · {row.author}
                {row.note ? ` · ${row.note}` : ''}
              </AppText>
            </Card>
          ))}
        </>
      ) : null}
      {adding ? <DowntimeSheet onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}

function DowntimeSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const [where, setWhere] = useState<ShiftBrigadeValue>({ date: todayYmd(), shift: 'day', brigade: user.brigade ?? 1 });
  const [minutes, setMinutes] = useState('');
  const [reason, setReason] = useState<DowntimeReason>('equipment');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | undefined>();
  const create = useCreateDowntime();

  const submit = () => {
    const value = Number(minutes.replace(',', '.'));
    if (!Number.isInteger(value) || value < 1 || value > MAX_MINUTES) return setError(t('down.errMinutes'));
    setError(undefined);
    create.mutate(
      { ...where, minutes: value, reason, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(t('ops.saved'));
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Sheet
      visible
      title={t('down.title')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('down.description')}</AppText>
      <ShiftBrigadeFields value={where} onChange={setWhere} />
      <Field label={t('down.minutes')} value={minutes} onChangeText={(v) => isValidDecimalInput(v) && setMinutes(v)} keyboardType="number-pad" error={error} />
      <Select label={t('ops.reason')} value={reason} options={DOWNTIME_REASONS.map((r) => ({ value: r, label: t(`down.reason.${r}`) }))} onChange={setReason} />
      <Field label={t('col.note')} value={note} onChangeText={setNote} multiline />
    </Sheet>
  );
}
