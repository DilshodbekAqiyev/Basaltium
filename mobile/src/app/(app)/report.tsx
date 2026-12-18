import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, Loading, MonthBar, Notice, Row, Screen, Segmented, SectionTitle, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { downloadMonthExport, useLockPeriod, useMonthReport, usePeriod } from '@/features/monthly-report/api';
import { hideCoreBrigades } from '@/features/monthly-report/hideBrigades';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, monthLabel } from '@/lib/dates';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { PRODUCT_SECTION_LABELS, RAW_SECTION_LABELS } from '@/lib/labels';
import { toast } from '@/lib/toast';

const ALL = 0;

/** The month's report. Phones get one card per item with its month figures instead of the day-by-day grid (that stays in the Excel file). */
export default function MonthlyReportScreen() {
  const t = useT();
  const { can } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [tab, setTab] = useState<'raw' | 'product'>('raw');
  const [brigade, setBrigade] = useState(ALL);
  const [exporting, setExporting] = useState(false);
  const report = useMonthReport(ym);
  const period = usePeriod(ym);
  const lock = useLockPeriod();
  const { coreBrigades } = useBrigades();
  const visibleKey = coreBrigades.map((b) => (b.inReport ? '1' : '0')).join('');
  const raw = report.data;
  const data = useMemo(() => raw && hideCoreBrigades(raw, [...visibleKey].map((c) => c === '1')), [raw, visibleKey]);
  const locked = period.data?.locked ?? data?.locked ?? false;
  const isEmpty = data !== undefined && data.rawSections.every((s) => s.rows.length === 0) && data.productSections.every((s) => s.rows.length === 0);
  // Index of the chosen brigade inside the per-brigade arrays (those hold only the brigades shown).
  const shownBrigades = coreBrigades.filter((b) => b.inReport);
  const brigadeIndex = shownBrigades.findIndex((b) => b.number === brigade);

  const exportExcel = async () => {
    setExporting(true);
    try {
      await downloadMonthExport(ym);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const toggleLock = () => {
    const next = !locked;
    confirmAction({
      title: t(next ? 'lock.closeTitle' : 'lock.openTitle', { month: monthLabel(ym) }),
      message: t(next ? 'lock.closeDescription' : 'lock.openDescription'),
      confirmLabel: next ? t('lock.closeConfirm') : t('lock.openConfirm'),
      destructive: !next,
      onConfirm: () =>
        lock.mutate(
          { ...ym, locked: next },
          { onSuccess: () => toast.success(t(next ? 'lock.closedToast' : 'lock.reopenedToast', { month: monthLabel(ym) })), onError: (e) => toast.error(errorMessage(e)) },
        ),
    });
  };

  const pickBrigade = <T,>(all: number, perBrigade: T[] | undefined): number => (brigadeIndex >= 0 && perBrigade ? Number(perBrigade[brigadeIndex] ?? 0) : all);

  return (
    <Screen onRefresh={() => Promise.all([report.refetch(), period.refetch()])}>
      <Stack.Screen options={{ title: t('report.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {data ? <AppText variant="label">{t('report.totalTons', { tons: formatTons(data.producedTons) })}</AppText> : null}
        {locked ? <Badge tone="warning" label={t('report.closed')} /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button kind="secondary" icon="download-outline" label={t('sheet.excel')} onPress={() => void exportExcel()} loading={exporting} disabled={!data} style={{ flex: 1 }} />
        {can('periodLock', 'update') && period.data ? <Button kind={locked ? 'secondary' : 'primary'} icon={locked ? 'lock-open-outline' : 'lock-closed-outline'} label={locked ? t('lock.openButton') : t('lock.closeButton')} onPress={toggleLock} loading={lock.isPending} style={{ flex: 1 }} /> : null}
      </View>

      {report.isPending ? <Loading /> : null}
      {report.isError && !data ? <ErrorState error={report.error} onRetry={() => void report.refetch()} /> : null}
      {isEmpty ? <EmptyState icon="document-text-outline" title={t('report.emptyTitle')} hint={t('report.emptyHint')} /> : null}

      {data && !isEmpty ? (
        <>
          <Segmented
            value={tab}
            options={[
              { value: 'raw', label: t('report.tabRaw') },
              { value: 'product', label: t('report.tabProduct') },
            ]}
            onChange={setTab}
          />
          <Select
            value={brigade}
            options={[{ value: ALL, label: t('history.allBrigades') }, ...shownBrigades.map((b) => ({ value: b.number, label: b.name }))]}
            onChange={setBrigade}
            label={t('entry.brigade')}
          />

          {tab === 'raw'
            ? data.rawSections.map((section) =>
                section.rows.length === 0 ? null : (
                  <View key={section.section} style={{ gap: 12 }}>
                    <SectionTitle>{RAW_SECTION_LABELS[section.section]}</SectionTitle>
                    {section.rows.map((row) => (
                      <Card key={row.item.id} style={{ gap: 2 }}>
                        <AppText style={{ fontWeight: '600' }}>{row.item.name}</AppText>
                        <Row label={t('raw.opening')} value={`${formatNumber(row.opening, 2)} ${row.item.unit}`} />
                        <Row label={t('raw.incoming')} value={`${formatNumber(row.incoming, 2)} ${row.item.unit}`} />
                        <Row label={t('raw.total')} value={`${formatNumber(pickBrigade(row.total, row.byBrigade), 2)} ${row.item.unit}`} tone="primary" />
                        {brigadeIndex < 0 && row.perTon !== null ? <Row label={t('raw.perTon')} value={formatNumber(row.perTon, 2)} /> : null}
                        <Row label={t('raw.closing')} value={`${formatNumber(row.closing, 2)} ${row.item.unit}`} last />
                      </Card>
                    ))}
                  </View>
                ),
              )
            : data.productSections.map((section) =>
                section.rows.length === 0 ? null : (
                  <View key={section.section} style={{ gap: 12 }}>
                    <SectionTitle>{PRODUCT_SECTION_LABELS[section.section]}</SectionTitle>
                    {section.rows.map((row) => (
                      <Card key={row.item.id} style={{ gap: 2 }}>
                        <AppText style={{ fontWeight: '600' }}>{row.item.name}</AppText>
                        <Row label={t('prod.produced')} value={`${formatPacks(pickBrigade(row.produced, row.byBrigade))} ${t('unit.pack')}`} tone="primary" />
                        {brigadeIndex < 0 ? <Row label={t('prod.sales')} value={formatPacks(row.sales)} /> : null}
                        {brigadeIndex < 0 ? <Row label={t('prod.stockTitle')} value={formatPacks(row.closing)} /> : null}
                        <Row label={t('prod.weightTitle')} value={formatTons(row.tons)} last />
                      </Card>
                    ))}
                  </View>
                ),
              )}
          {tab === 'product' ? (
            <Card>
              <AppText variant="label" tone="muted">
                {t('prod.grand')}
              </AppText>
              <AppText variant="heading">
                {formatPacks(data.productGrandTotal.produced)} {t('unit.pack')} · {formatTons(data.productGrandTotal.tons)} {t('unit.tn')}
              </AppText>
            </Card>
          ) : null}
          <Notice tone="warning">{t('report.dayHint', { warehouse: '', brigades: shownBrigades.map((b) => b.code).join(', ') })}</Notice>
        </>
      ) : null}
    </Screen>
  );
}
