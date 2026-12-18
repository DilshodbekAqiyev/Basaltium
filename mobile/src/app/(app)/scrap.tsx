import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, Field, Loading, MonthBar, Row, Screen, SectionTitle, Select, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { SCRAP_REASONS, useCreateScrap, useDeleteScrap, useScrap, type ScrapReason } from '@/features/operations/api';
import { ShiftBrigadeFields, type ShiftBrigadeValue } from '@/features/operations/ShiftBrigadeFields';
import { useBrigades, useCatalog } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber, isValidDecimalInput, parseDecimal } from '@/lib/format';
import { SHIFT_SHORT } from '@/lib/labels';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';

/** The month's scrap (brak): products that came out unusable, with totals by reason and brigade. */
export default function ScrapScreen() {
  const t = useT();
  const palette = usePalette();
  const { can } = useAuth();
  const { byNumber } = useBrigades();
  const [ym, setYm] = useState(currentYearMonth);
  const [adding, setAdding] = useState(false);
  const scrap = useScrap(ym.year, ym.month);
  const remove = useDeleteScrap();
  const data = scrap.data;
  const packs = (value: number) => `${formatNumber(value, 0)} ${t('unit.pack')}`;

  const askDelete = (id: string) =>
    confirmAction({
      title: t('ops.deleteTitle'),
      message: t('ops.deleteDescription'),
      confirmLabel: t('act.delete'),
      onConfirm: () => remove.mutate(id, { onSuccess: () => toast.success(t('ops.deleted')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  return (
    <Screen onRefresh={() => scrap.refetch()}>
      <Stack.Screen options={{ title: t('scrap.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      {can('scrap', 'create') ? <Button icon="add" label={t('ops.add')} onPress={() => setAdding(true)} block /> : null}
      {scrap.isPending ? <Loading /> : null}
      {scrap.isError && !data ? <ErrorState error={scrap.error} onRetry={() => void scrap.refetch()} /> : null}
      {data ? (
        <>
          <Card>
            <Row label={t('ops.total')} value={packs(data.totalPacks)} tone="primary" last={data.byReason.length === 0 && data.byBrigade.length === 0} />
            {data.byReason.map((r) => (
              <Row key={r.reason} label={t(`scrap.reason.${r.reason}`)} value={packs(r.packs)} />
            ))}
            {data.byBrigade.map((b, index) => (
              <Row key={b.brigade} label={byNumber(b.brigade).name} value={packs(b.packs)} last={index === data.byBrigade.length - 1} />
            ))}
          </Card>
          <SectionTitle>{t('scrap.title')}</SectionTitle>
          {data.items.length === 0 ? <EmptyState icon="trash-bin-outline" title={t('ops.empty')} /> : null}
          {data.items.map((row) => (
            <Card key={row.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Badge label={t(`scrap.reason.${row.reason}`)} />
                <AppText style={{ flex: 1, fontWeight: '600' }}>
                  {row.productName} · {packs(row.packs)}
                </AppText>
                {can('scrap', 'delete') ? (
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
      {adding ? <ScrapSheet onClose={() => setAdding(false)} /> : null}
    </Screen>
  );
}

function ScrapSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const catalog = useCatalog();
  const [where, setWhere] = useState<ShiftBrigadeValue>({ date: todayYmd(), shift: 'day', brigade: user.brigade ?? 1 });
  const [product, setProduct] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState<ScrapReason>('crack');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ product?: string; packs?: string }>({});
  const create = useCreateScrap();
  const products = (catalog.data?.products ?? []).filter((p) => p.active && !p.testOnly);

  const submit = () => {
    const value = parseDecimal(amount);
    const next = {
      product: product ? undefined : t('scrap.errProduct'),
      packs: value !== null && value > 0 ? undefined : t('scrap.errPacks'),
    };
    setErrors(next);
    if (next.product || next.packs || value === null) return;
    create.mutate(
      { ...where, product, packs: value, reason, note: note.trim() },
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
      title={t('scrap.title')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('scrap.description')}</AppText>
      <ShiftBrigadeFields value={where} onChange={setWhere} />
      <Select label={t('scrap.product')} value={product || null} options={products.map((p) => ({ value: p.id, label: p.name }))} onChange={setProduct} placeholder={t('act.choose')} />
      {errors.product ? (
        <AppText variant="caption" tone="danger">
          {errors.product}
        </AppText>
      ) : null}
      <Field label={t('scrap.packs')} value={amount} onChangeText={(v) => isValidDecimalInput(v) && setAmount(v)} keyboardType="decimal-pad" error={errors.packs} />
      <Select label={t('ops.reason')} value={reason} options={SCRAP_REASONS.map((r) => ({ value: r, label: t(`scrap.reason.${r}`) }))} onChange={setReason} />
      <Field label={t('col.note')} value={note} onChangeText={setNote} multiline />
    </Sheet>
  );
}
