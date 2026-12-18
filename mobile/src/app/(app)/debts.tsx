import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, DayBar, EmptyState, ErrorState, Field, Loading, Row, Screen, SearchBox, Sheet, Stat } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useAddPayment, useDebts, useDeletePayment, usePayments } from '@/features/operations/api';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber, isValidDecimalInput, parseDecimal } from '@/lib/format';
import { includesText, toNeedle } from '@/lib/search';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';

const money = (value: number): string => formatNumber(value, 0);

/** What each customer owes: nakladnoy totals less received payments. */
export default function DebtsScreen() {
  const t = useT();
  const { can } = useAuth();
  const debts = useDebts();
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<{ customer: string } | null>(null);
  const data = debts.data;
  const needle = toNeedle(search);
  const shown = (data?.customers ?? []).filter((c) => needle === '' || includesText(c.customer, needle));

  return (
    <Screen onRefresh={() => debts.refetch()}>
      <Stack.Screen options={{ title: t('debt.title') }} />
      {can('debts', 'create') ? <Button icon="add" label={t('debt.addPayment')} onPress={() => setSheet({ customer: '' })} block /> : null}
      {debts.isPending ? <Loading /> : null}
      {debts.isError && !data ? <ErrorState error={debts.error} onRetry={() => void debts.refetch()} /> : null}
      {data ? (
        <>
          <Stat label={t('debt.totalDebt')} value={money(data.totalDebt)} tone="primary" />
          <SearchBox value={search} onChangeText={setSearch} placeholder={t('debt.search')} />
          {shown.length === 0 ? <EmptyState icon="wallet-outline" title={t('debt.none')} /> : null}
          {shown.map((c) => (
            <Card key={c.customer} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AppText style={{ fontWeight: '600', flex: 1 }}>{c.customer}</AppText>
                {c.unpriced > 0 ? <Badge label={t('debt.unpriced', { count: c.unpriced })} /> : null}
              </View>
              <Row label={t('debt.sold')} value={money(c.sold)} />
              <Row label={t('debt.paid')} value={money(c.paid)} />
              <Row label={t('debt.debt')} value={c.debt < 0 ? `${money(-c.debt)} (${t('debt.prepaid')})` : money(c.debt)} tone={c.debt > 0 ? 'danger' : undefined} />
              <Row label={t('debt.lastPayment')} value={c.lastPaymentDate ? formatDateShort(c.lastPaymentDate) : '—'} last />
              <Button kind="secondary" label={t('debt.payments')} onPress={() => setSheet({ customer: c.customer })} />
            </Card>
          ))}
        </>
      ) : null}
      {sheet ? <PaymentsSheet customer={sheet.customer} names={(data?.customers ?? []).map((c) => c.customer)} onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}

/** A customer's payments with a form to add one; `customer` is empty when the payment is for a new name. */
function PaymentsSheet({ customer, names, onClose }: { customer: string; names: string[]; onClose: () => void }) {
  const t = useT();
  const palette = usePalette();
  const { can } = useAuth();
  const [name, setName] = useState(customer);
  const [date, setDate] = useState(todayYmd());
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ customer?: string; amount?: string }>({});
  const payments = usePayments(customer || null);
  const add = useAddPayment();
  const remove = useDeletePayment();
  const suggestions = !customer && name.trim() ? names.filter((n) => includesText(n, toNeedle(name)) && n !== name).slice(0, 4) : [];

  const submit = () => {
    const value = parseDecimal(amount);
    const next = {
      customer: name.trim() ? undefined : t('debt.errCustomer'),
      amount: value !== null && value >= 1 ? undefined : t('debt.errAmount'),
    };
    setErrors(next);
    if (next.customer || next.amount || value === null) return;
    add.mutate(
      { customer: name.trim(), date, amount: value, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(t('ops.saved'));
          setAmount('');
          setNote('');
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  const askDelete = (id: string) =>
    confirmAction({
      title: t('ops.deleteTitle'),
      message: t('ops.deleteDescription'),
      confirmLabel: t('act.delete'),
      onConfirm: () => remove.mutate(id, { onSuccess: () => toast.success(t('ops.deleted')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  return (
    <Sheet visible title={customer || t('debt.addPayment')} onClose={onClose}>
      {can('debts', 'create') ? (
        <View style={{ gap: 12 }}>
          {!customer ? (
            <>
              <Field label={t('debt.customer')} value={name} onChangeText={setName} error={errors.customer} />
              {suggestions.map((n) => (
                <Pressable key={n} accessibilityRole="button" onPress={() => setName(n)}>
                  <AppText tone="muted">{n}</AppText>
                </Pressable>
              ))}
            </>
          ) : null}
          <DayBar value={date} onChange={setDate} />
          <Field label={t('debt.amount')} value={amount} onChangeText={(v) => isValidDecimalInput(v) && setAmount(v)} keyboardType="decimal-pad" error={errors.amount} />
          <Field label={t('col.note')} value={note} onChangeText={setNote} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={add.isPending} block />
        </View>
      ) : null}
      {customer ? (
        <View style={{ gap: 4 }}>
          <AppText variant="label">{t('debt.payments')}</AppText>
          {payments.isPending ? <Loading /> : null}
          {payments.data && payments.data.items.length === 0 ? <AppText tone="muted">{t('debt.noPayments')}</AppText> : null}
          {payments.data?.items.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AppText style={{ flex: 1 }}>
                {formatDateShort(p.date)} · {money(p.amount)}
                {p.note ? ` · ${p.note}` : ''}
              </AppText>
              {can('debts', 'delete') ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t('act.delete')} hitSlop={10} onPress={() => askDelete(p.id)}>
                  <Ionicons name="trash-outline" size={22} color={palette.danger} />
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}
