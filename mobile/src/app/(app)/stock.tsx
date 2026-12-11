import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Card, DayBar, EmptyState, ErrorState, Loading, Screen, SearchBox, SectionTitle } from '@/components/ui';
import { useWarehouseStock } from '@/features/warehouse/api';
import { useT } from '@/i18n/store';
import { todayYmd } from '@/lib/dates';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import { includesText, toNeedle } from '@/lib/search';
import { usePalette } from '@/lib/theme';
import type { ProductSection, StockRowDto } from '@/lib/types';

/** Rows arrive in report order (section by section); this keeps that order and starts a group at each new section. */
function groupBySection(rows: StockRowDto[]): { section: ProductSection; rows: StockRowDto[] }[] {
  const groups: { section: ProductSection; rows: StockRowDto[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.section === row.section) last.rows.push(row);
    else groups.push({ section: row.section, rows: [row] });
  }
  return groups;
}

/** Finished goods in the warehouse on one day: opening, produced, sold, closing balance. */
export default function StockScreen() {
  const t = useT();
  const palette = usePalette();
  const [date, setDate] = useState(todayYmd);
  const [search, setSearch] = useState('');
  const stock = useWarehouseStock(date);
  const sheet = stock.data;
  const needle = toNeedle(search);
  const shown = (sheet?.rows ?? []).filter((r) => needle === '' || includesText(r.name, needle));
  // While searching the totals follow the rows shown.
  const totals =
    !sheet || needle === ''
      ? sheet?.totals
      : shown.reduce(
          (sum, r) => ({ opening: sum.opening + r.opening, produced: sum.produced + r.produced, sold: sum.sold + r.sold, balance: sum.balance + r.balance, m3: sum.m3 + r.m3, tons: sum.tons + r.tons }),
          { opening: 0, produced: 0, sold: 0, balance: 0, m3: 0, tons: 0 },
        );

  return (
    <Screen onRefresh={() => stock.refetch()}>
      <Stack.Screen options={{ title: t('wh.st.title') }} />
      <DayBar value={date} onChange={setDate} />
      <AppText variant="caption" tone="muted">
        {t('wh.st.formula')}
      </AppText>
      {sheet && sheet.rows.length > 0 ? <SearchBox value={search} onChangeText={setSearch} placeholder={t('wh.st.search')} /> : null}

      {stock.isPending ? <Loading /> : null}
      {stock.isError && !sheet ? <ErrorState error={stock.error} onRetry={() => void stock.refetch()} /> : null}
      {sheet && sheet.rows.length === 0 ? <EmptyState icon="cube-outline" title={t('wh.st.empty')} /> : null}
      {sheet && sheet.rows.length > 0 && shown.length === 0 ? <EmptyState icon="search-outline" title={t('wh.st.noMatch')} /> : null}

      {totals && shown.length > 0 ? (
        <Card style={{ gap: 4 }}>
          <AppText variant="label" tone="muted">
            {t('entry.total')}
          </AppText>
          <AppText variant="heading">
            {formatPacks(totals.balance)} {t('unit.pack')} · {formatNumber(totals.m3, 2)} {t('unit.m3')} · {formatTons(totals.tons)} {t('unit.tn')}
          </AppText>
          <AppText variant="caption" tone="muted">
            {t('wh.st.opening')} {formatPacks(totals.opening)} · {t('wh.st.produced')} {formatPacks(totals.produced)} · {t('wh.st.sold')} {formatPacks(totals.sold)}
          </AppText>
        </Card>
      ) : null}

      {groupBySection(shown).map((group) => (
        <View key={group.section} style={{ gap: 12 }}>
          <SectionTitle>{PRODUCT_SECTION_LABELS[group.section]}</SectionTitle>
          {group.rows.map((row) => (
            <Card key={row.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontWeight: '600' }}>{row.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {t('wh.perPack', { count: row.perPack })}
                  </AppText>
                </View>
                {row.balance < 0 ? <Badge tone="danger" label={formatPacks(row.balance)} /> : <AppText variant="number">{formatPacks(row.balance)}</AppText>}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 6 }}>
                <Cell label={t('wh.st.opening')} value={formatPacks(row.opening)} />
                <Cell label={t('wh.st.produced')} value={row.produced ? formatPacks(row.produced) : '—'} />
                <Cell label={t('wh.st.sold')} value={row.sold ? formatPacks(row.sold) : '—'} />
                <Cell label={t('col.tons')} value={formatTons(row.tons)} />
              </View>
            </Card>
          ))}
        </View>
      ))}
    </Screen>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <AppText variant="number">{value}</AppText>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}
