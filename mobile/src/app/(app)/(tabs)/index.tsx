import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Badge, Card, EmptyState, ErrorState, Loading, MonthBar, Row, Screen, SectionTitle, Stat, StatGrid } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useDashboard } from '@/features/dashboard/api';
import { PlanCard } from '@/features/dashboard/PlanCard';
import { useBrigades, useCurrentShift, useIsSandboxed } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { currentYearMonth } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { SHIFT_SHORT } from '@/lib/labels';
import { canOpenDashboard } from '@/lib/nav';
import { radius, space, usePalette } from '@/lib/theme';

/** Home: the month's production figures for the roles that read them; the others land on their own sections. */
export default function HomeScreen() {
  const { user } = useAuth();
  const sandboxed = useIsSandboxed(user);
  if (!canOpenDashboard(user) || sandboxed) return <Redirect href="/menu" />;
  return <Dashboard />;
}

function Dashboard() {
  const t = useT();
  const palette = usePalette();
  const [period, setPeriod] = useState(currentYearMonth);
  const dashboard = useDashboard(period);
  const current = useCurrentShift();
  const { byNumber } = useBrigades();
  const data = dashboard.data;
  const maxTons = Math.max(1, ...(data?.brigades.filter((b) => b.shown).map((b) => b.tons) ?? [1]));

  return (
    <Screen onRefresh={() => Promise.all([dashboard.refetch(), current.refetch()])}>
      <MonthBar value={period} onChange={setPeriod} />

      {current.data ? (
        <Card style={styles.shiftCard}>
          <View style={styles.shiftText}>
            <AppText variant="caption" tone="muted">
              {t('kpi.currentShift')}
            </AppText>
            <AppText variant="heading">{SHIFT_SHORT[current.data.shift]}</AppText>
          </View>
          {current.data.brigade ? <Badge tone="primary" label={byNumber(current.data.brigade).name} /> : <Badge label="—" />}
        </Card>
      ) : null}

      {dashboard.isPending ? <Loading /> : null}
      {dashboard.isError && !data ? <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} /> : null}

      {data ? (
        <>
          {data.locked ? <Badge tone="warning" label={t('dashboard.locked')} /> : null}
          <StatGrid>
            <Stat label={t('kpi.produced')} value={formatNumber(data.producedTonsWithExtras, 2)} unit={t('unit.tn')} tone="primary" />
            <Stat label={t('kpi.packs')} value={formatNumber(data.producedPacks, 0)} unit={t('unit.pack')} />
            <Stat label={t('kpi.volume')} value={formatNumber(data.producedM3, 2)} unit={t('unit.m3')} />
          </StatGrid>

          <PlanCard year={period.year} month={period.month} />

          <SectionTitle>{t('brigades.title')}</SectionTitle>
          <Card style={{ gap: space.lg }}>
            {data.brigades
              .filter((b) => b.shown)
              .map((b) => (
                <View key={b.number} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <AppText variant="label">{byNumber(b.number).name}</AppText>
                    <AppText variant="number">
                      {formatNumber(b.tons, 2)} {t('unit.tn')}
                    </AppText>
                  </View>
                  <View style={[styles.track, { backgroundColor: palette.secondary }]}>
                    <View style={[styles.fill, { backgroundColor: palette.primary, width: `${Math.max(2, (b.tons / maxTons) * 100)}%` }]} />
                  </View>
                  <AppText variant="caption" tone="muted">
                    {t('brigades.shifts', { count: b.shifts })} ·{' '}
                    {b.kgPerHour === null ? t('brigades.kgPerHourNone') : t('brigades.kgPerHour', { value: formatNumber(b.kgPerHour, 0) })}
                  </AppText>
                </View>
              ))}
            {data.producedTons === 0 ? <EmptyState icon="stats-chart-outline" title={t('daily.empty')} hint={t('daily.emptyHint')} /> : null}
          </Card>

          {data.norms.length > 0 ? (
            <>
              <SectionTitle>{t('norms.title')}</SectionTitle>
              <Card>
                {data.norms.map((n, index) => {
                  const over = n.norm !== null && n.actual !== null && n.actual > n.norm;
                  return (
                    <Row
                      key={n.id}
                      label={n.name}
                      sub={`${t('norms.norm')}: ${n.norm === null ? '—' : formatNumber(n.norm, 2)} ${n.unit}`}
                      value={n.actual === null ? '—' : `${formatNumber(n.actual, 2)} ${n.unit}`}
                      tone={over ? 'danger' : 'default'}
                      last={index === data.norms.length - 1}
                    />
                  );
                })}
              </Card>
            </>
          ) : null}

          {data.sales ? (
            <>
              <SectionTitle>{t('warehouse.sales.title')}</SectionTitle>
              <StatGrid>
                <Stat label={t('warehouse.sales.invoices')} value={String(data.sales.sales)} />
                <Stat label={t('col.tons')} value={formatNumber(data.sales.tons, 2)} unit={t('unit.tn')} />
                <Stat label={t('col.volume')} value={formatNumber(data.sales.m3, 2)} unit={t('unit.m3')} />
              </StatGrid>
              {data.sales.byCustomer.length > 0 ? (
                <Card>
                  <AppText variant="label" tone="muted">
                    {t('warehouse.sales.byCustomer')}
                  </AppText>
                  {data.sales.byCustomer.slice(0, 5).map((c, index, list) => (
                    <Row key={c.name} label={c.name} value={`${formatNumber(c.tons, 2)} ${t('unit.tn')}`} last={index === list.length - 1} />
                  ))}
                </Card>
              ) : null}
            </>
          ) : null}

          {data.payroll ? (
            <>
              <SectionTitle>{t('pay.title')}</SectionTitle>
              <StatGrid>
                <Stat label={t('att.pay.fund')} value={formatNumber(data.payroll.fund, 0)} />
                <Stat label={t('att.pay.sumTotal')} value={formatNumber(data.payroll.total, 0)} tone="primary" />
                <Stat label={t('att.pay.sumExtra')} value={formatNumber(data.payroll.extra, 0)} />
                <Stat label={t('att.pay.sumFromFund')} value={formatNumber(data.payroll.fromFund, 0)} />
              </StatGrid>
              {data.payroll.fund === 0 ? (
                <AppText variant="caption" tone="muted">
                  {t('pay.empty')}
                </AppText>
              ) : (
                <Card>
                  <AppText variant="label" tone="muted">
                    {t('pay.byBrigade')}
                  </AppText>
                  {data.payroll.brigades.map((b, index, list) => (
                    <Row key={b.number} label={b.name} value={formatNumber(b.total, 0)} sub={`${t('att.pay.fund')}: ${formatNumber(b.fund, 0)}`} last={index === list.length - 1} />
                  ))}
                </Card>
              )}
            </>
          ) : null}

          {data.stock ? (
            <>
              <SectionTitle>{t('warehouse.stock.title')}</SectionTitle>
              <Card>
                <AppText variant="caption" tone="muted">
                  {t('warehouse.stock.asOf', { date: data.stock.date })}
                </AppText>
                <Row label={t('col.packs')} value={formatNumber(data.stock.totals.packs, 0)} />
                <Row label={t('col.volume')} value={`${formatNumber(data.stock.totals.m3, 2)} ${t('unit.m3')}`} />
                <Row label={t('col.weight')} value={`${formatNumber(data.stock.totals.tons, 2)} ${t('unit.tn')}`} last />
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  shiftCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shiftText: { gap: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  track: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
