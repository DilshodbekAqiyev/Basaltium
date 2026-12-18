import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import * as Print from 'expo-print';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, Loading, MonthBar, Row, Screen, SearchBox, SectionTitle } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { downloadNakladnoy, useCancelSale, useDeleteSale, useSaleMeta, useSales, useSendNakladnoyTelegram } from '@/features/sales/api';
import { nakladnoyHtml } from '@/features/sales/printNakladnoy';
import { SaleSheet } from '@/features/sales/SaleSheet';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { includesText, toNeedle } from '@/lib/search';
import { space, usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import type { SaleDto } from '@/lib/types';

type DialogState = { sale: SaleDto | null } | null;

/** The month's sales: who bought what, the nakladnoy of each sale to print or share, new / edit / cancel. */
export default function SalesScreen() {
  const t = useT();
  const palette = usePalette();
  const { can, canEditSales } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const sales = useSales(ym.year, ym.month);
  const meta = useSaleMeta();
  const cancel = useCancelSale();
  const remove = useDeleteSale();
  const sendToTelegram = useSendNakladnoyTelegram();
  const data = sales.data;
  const canWrite = canEditSales && data !== undefined && !data.locked;

  const needle = toNeedle(search);
  const shown = (data?.sales ?? []).filter(
    (s) => needle === '' || includesText([s.number, s.customer, s.customerAddress, s.vehicle, s.driver, ...s.lines.map((l) => l.name)].filter(Boolean).join(' '), needle),
  );
  // Cancelled nakladnoys never count towards the totals; while searching the totals follow the rows shown.
  const totals =
    needle === ''
      ? data?.totals
      : shown
          .filter((s) => s.status !== 'cancelled')
          .reduce((sum, s) => ({ sales: sum.sales + 1, packs: sum.packs + s.totals.packs, m3: sum.m3 + s.totals.m3, tons: sum.tons + s.totals.tons, amount: null }), {
            sales: 0,
            packs: 0,
            m3: 0,
            tons: 0,
            amount: null as number | null,
          });

  const share = async (sale: SaleDto) => {
    setBusyId(sale.id);
    try {
      await downloadNakladnoy(sale);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const sendTelegram = (sale: SaleDto) => {
    setBusyId(sale.id);
    sendToTelegram.mutate(sale.id, {
      onSuccess: () => toast.success(t('sale.telegramSent')),
      onError: (e) => toast.error(errorMessage(e)),
      onSettled: () => setBusyId(null),
    });
  };

  const print = async (sale: SaleDto) => {
    try {
      await Print.printAsync({ html: nakladnoyHtml(sale) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const askCancel = (sale: SaleDto) =>
    confirmAction({
      title: t('sale.cancelTitle'),
      message: t('sale.cancelDescription', { number: sale.number, customer: sale.customer, packs: sale.totals.packs }),
      confirmLabel: t('sale.cancelTitle'),
      onConfirm: () =>
        cancel.mutate(sale.id, { onSuccess: () => toast.success(t('sale.cancelledToast')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  const askDelete = (sale: SaleDto) =>
    confirmAction({
      title: t('sale.deleteTitle'),
      message: t('sale.deleteDescription', { number: sale.number, customer: sale.customer, packs: sale.totals.packs }),
      confirmLabel: t('sale.deleteTitle'),
      onConfirm: () =>
        remove.mutate(sale.id, { onSuccess: () => toast.success(t('sale.deletedToast')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  return (
    <Screen onRefresh={() => Promise.all([sales.refetch(), meta.refetch()])}>
      <Stack.Screen options={{ title: t('sale.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      {canWrite && meta.data ? <Button icon="add" label={t('sale.new')} onPress={() => setDialog({ sale: null })} block /> : null}
      <SearchBox value={search} onChangeText={setSearch} placeholder={t('sale.search')} />

      {sales.isPending ? <Loading /> : null}
      {sales.isError && !data ? <ErrorState error={sales.error} onRetry={() => void sales.refetch()} /> : null}

      {totals ? (
        <Card>
          <AppText variant="label" tone="muted">
            {t('sale.totalActive')}
          </AppText>
          <AppText variant="heading">
            {t('sale.totals', {
              count: totals.sales,
              packs: formatNumber(totals.packs, 0),
              m3: formatNumber(totals.m3, 3, 3),
              tons: formatNumber(totals.tons, 3),
            })}
          </AppText>
          {totals.amount !== null && totals.amount !== undefined ? <AppText variant="number" tone="primary">{formatNumber(totals.amount, 0)}</AppText> : null}
        </Card>
      ) : null}

      {data && shown.length === 0 ? <EmptyState icon="receipt-outline" title={needle ? t('sale.noMatch') : t('sale.empty')} hint={needle ? undefined : t('sale.emptyHint')} /> : null}

      {shown.map((sale) => {
        const cancelled = sale.status === 'cancelled';
        return (
          <Card key={sale.id} style={[styles.sale, cancelled && { opacity: 0.6 }]}>
            <View style={styles.head}>
              <View style={styles.flex}>
                <AppText variant="heading" numberOfLines={2}>
                  {sale.customer}
                </AppText>
                <AppText variant="caption" tone="muted">
                  №{sale.number} · {formatDateShort(sale.date)}
                </AppText>
              </View>
              {cancelled ? <Badge tone="danger" label={t('sale.cancelledBadge')} /> : null}
            </View>
            {sale.lines.map((line) => (
              <View key={line.product} style={styles.line}>
                <AppText style={styles.flex} numberOfLines={2}>
                  {line.name}
                </AppText>
                <AppText variant="number">{formatNumber(line.packs, 0)}</AppText>
              </View>
            ))}
            <View style={[styles.foot, { borderTopColor: palette.border }]}>
              <AppText variant="caption" tone="muted">
                {formatNumber(sale.totals.packs, 0)} {t('unit.pack')} · {formatNumber(sale.totals.m3, 3, 3)} {t('unit.m3')} · {formatNumber(sale.totals.tons, 3)} {t('unit.tn')}
              </AppText>
              {sale.vehicle || sale.driver ? (
                <AppText variant="caption" tone="muted">
                  {[sale.vehicle, sale.driver].filter(Boolean).join(' · ')}
                </AppText>
              ) : null}
              {sale.totals.amount !== null ? <AppText variant="number">{formatNumber(sale.totals.amount, 0)}</AppText> : null}
            </View>
            <View style={styles.actions}>
              {Platform.OS !== 'web' ? <IconAction icon="print-outline" label={t('sale.printAria')} onPress={() => void print(sale)} /> : null}
              <IconAction icon="share-outline" label={t('sale.downloadAria')} onPress={() => void share(sale)} busy={busyId === sale.id} />
              <IconAction icon="paper-plane-outline" label={t('sale.telegramAria')} onPress={() => sendTelegram(sale)} busy={busyId === sale.id} />
              {canWrite && !cancelled ? <IconAction icon="create-outline" label={t('sale.dlg.titleEdit', { number: sale.number })} onPress={() => setDialog({ sale })} /> : null}
              {canWrite && !cancelled ? <IconAction icon="close-circle-outline" label={t('sale.cancelTitle')} tone="danger" onPress={() => askCancel(sale)} /> : null}
              {can('sales', 'delete') && !data?.locked ? <IconAction icon="trash-outline" label={t('sale.deleteAria')} tone="danger" onPress={() => askDelete(sale)} /> : null}
            </View>
          </Card>
        );
      })}

      {data && needle === '' && data.byCustomer.length > 0 ? (
        <>
          <SectionTitle>{t('sale.byCustomer')}</SectionTitle>
          <Card>
            {data.byCustomer.map((r, i) => (
              <Row key={r.key} label={r.name} sub={`${r.sales} · ${formatNumber(r.packs, 0)} ${t('unit.pack')}`} value={`${formatNumber(r.tons, 3)} ${t('unit.tn')}`} last={i === data.byCustomer.length - 1} />
            ))}
          </Card>
          <SectionTitle>{t('sale.byProduct')}</SectionTitle>
          <Card>
            {data.byProduct.map((r, i) => (
              <Row key={r.key} label={r.name} sub={`${formatNumber(r.packs, 0)} ${t('unit.pack')}`} value={`${formatNumber(r.m3, 3, 3)} ${t('unit.m3')}`} last={i === data.byProduct.length - 1} />
            ))}
          </Card>
        </>
      ) : null}

      {dialog && meta.data ? <SaleSheet sale={dialog.sale} defaultDate={todayYmd()} meta={meta.data} onClose={() => setDialog(null)} /> : null}
    </Screen>
  );
}

function IconAction({ icon, label, onPress, tone = 'default', busy = false }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; tone?: 'default' | 'danger'; busy?: boolean }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: palette.secondary, opacity: busy ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={icon} size={22} color={tone === 'danger' ? palette.danger : palette.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sale: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, gap: 2 },
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  action: { width: 48, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
