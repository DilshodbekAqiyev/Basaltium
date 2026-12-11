import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, DayBar, ErrorState, Loading, MonthBar, Screen, Select, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { downloadScheduleExport, useGenerateSchedule, useSchedule, useUpdateSchedule } from '@/features/schedule/api';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { currentYearMonth, daysInMonth, formatDateLong, isoDate, monthLabel, todayYmd, type YearMonth } from '@/lib/dates';
import { SHIFT_SHORT } from '@/lib/labels';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { BRIGADE_NUMBERS, type BrigadeNumber, type SchedulePattern, type Shift } from '@/lib/types';

const NONE = 0;
const PATTERNS: SchedulePattern[] = ['2-2-4', '1-1-2'];

/** Which brigade works which shift, day by day. Editors tap a slot to change it; others only look. */
export default function ScheduleScreen() {
  const t = useT();
  const palette = usePalette();
  const { user, canViewAll, canEditSchedule } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const schedule = useSchedule(ym);
  const update = useUpdateSchedule();
  const { coreBrigades, byNumber } = useBrigades();
  const assignments = schedule.data?.assignments ?? [];
  const lookup = new Map(assignments.map((a) => [`${a.date}|${a.shift}`, a.brigade]));
  const highlight = canViewAll ? null : user.brigade;
  const today = todayYmd();
  const days = Array.from({ length: daysInMonth(ym.year, ym.month) }, (_, i) => isoDate(ym.year, ym.month, i + 1));

  const assign = (date: string, shift: Shift, brigade: number) =>
    update.mutate([{ date, shift, brigade: brigade === NONE ? null : (brigade as BrigadeNumber) }], {
      onSuccess: () => toast.success(t('sch.updated')),
      onError: (e) => toast.error(errorMessage(e)),
    });

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadScheduleExport(ym);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const options = [{ value: NONE, label: t('sch.unassigned') }, ...coreBrigades.map((b) => ({ value: b.number as number, label: b.name }))];

  return (
    <Screen onRefresh={() => schedule.refetch()}>
      <Stack.Screen options={{ title: t('sch.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      <AppText variant="caption" tone="muted">
        {canEditSchedule ? t('sch.descEdit') : canViewAll ? t('sch.descView') : t('sch.descOwn')}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button kind="secondary" icon="download-outline" label={t('sheet.excel')} onPress={() => void exportExcel()} loading={exporting} disabled={!schedule.data} style={{ flex: 1 }} />
        {canEditSchedule ? <Button icon="sparkles-outline" label={t('sch.gen.button')} onPress={() => setGenerating(true)} style={{ flex: 1 }} /> : null}
      </View>
      <View style={{ gap: 4 }}>
        {coreBrigades.map((b) => (
          <AppText key={b.number} variant="caption" tone="muted">
            {b.name}: {t('sch.shiftsCount', { count: assignments.filter((a) => a.brigade === b.number).length })}
            {b.brigadierName ? ` · ${b.brigadierName}` : ''}
          </AppText>
        ))}
      </View>
      {schedule.isPending ? <Loading /> : null}
      {schedule.isError && !schedule.data ? <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} /> : null}
      {schedule.data
        ? days.map((date) => (
            <Card key={date} style={[{ gap: 8 }, date === today && { borderColor: palette.primary, borderWidth: 2 }]}>
              <AppText style={{ fontWeight: '600' }}>{formatDateLong(date)}</AppText>
              {(['day', 'night'] as const).map((shift) => {
                const brigade = lookup.get(`${date}|${shift}`) ?? null;
                const mine = highlight !== null && brigade === highlight;
                return canEditSchedule ? (
                  <Select key={shift} label={SHIFT_SHORT[shift]} value={brigade ?? NONE} options={options} onChange={(v) => assign(date, shift, v)} />
                ) : (
                  <View key={shift} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <AppText tone="muted">{SHIFT_SHORT[shift]}</AppText>
                    <AppText style={{ fontWeight: mine ? '700' : '400', color: mine ? palette.primary : palette.text }}>{brigade ? byNumber(brigade).name : '—'}</AppText>
                  </View>
                );
              })}
            </Card>
          ))
        : null}
      {generating ? <GenerateSheet ym={ym} onClose={() => setGenerating(false)} /> : null}
    </Screen>
  );
}

function GenerateSheet({ ym, onClose }: { ym: YearMonth; onClose: () => void }) {
  const t = useT();
  const [pattern, setPattern] = useState<SchedulePattern>('2-2-4');
  const [anchorDate, setAnchorDate] = useState(() => isoDate(ym.year, ym.month, 1));
  const [order, setOrder] = useState<number[]>([...BRIGADE_NUMBERS]);
  const { byNumber } = useBrigades();
  const generate = useGenerateSchedule();
  const isPermutation = new Set(order).size === BRIGADE_NUMBERS.length;

  const submit = () =>
    generate.mutate(
      { year: ym.year, month: ym.month, pattern, anchorDate, order: order as BrigadeNumber[] },
      {
        onSuccess: () => {
          toast.success(t('sch.gen.done', { month: monthLabel(ym) }));
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  return (
    <Sheet
      visible
      title={t('sch.gen.title')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('sch.gen.submit')} icon="checkmark" onPress={submit} disabled={!isPermutation} loading={generate.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('sch.gen.description', { month: monthLabel(ym) })}</AppText>
      <Select label={t('sch.gen.pattern')} value={pattern} options={PATTERNS.map((p) => ({ value: p, label: p, hint: t(p === '2-2-4' ? 'sch.gen.help224' : 'sch.gen.help112') }))} onChange={setPattern} />
      <View style={{ gap: 4 }}>
        <AppText variant="label">{t('sch.gen.anchor')}</AppText>
        <DayBar value={anchorDate} onChange={setAnchorDate} />
        <AppText variant="caption" tone="muted">
          {t('sch.gen.anchorHelp')}
        </AppText>
      </View>
      <AppText variant="label">{t('sch.gen.order')}</AppText>
      {order.map((value, index) => (
        <Select
          key={index}
          label={t('sch.gen.place', { number: index + 1 })}
          value={value}
          options={BRIGADE_NUMBERS.map((n) => ({ value: n as number, label: byNumber(n).name }))}
          onChange={(v) => setOrder((prev) => prev.map((x, i) => (i === index ? v : x)))}
        />
      ))}
      {!isPermutation ? (
        <AppText variant="caption" tone="danger">
          {t('sch.gen.orderErr')}
        </AppText>
      ) : null}
    </Sheet>
  );
}
