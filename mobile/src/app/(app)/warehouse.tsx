import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, DayBar, EmptyState, ErrorState, Field, Loading, MonthBar, Notice, Screen, Segmented, SectionTitle, Select, Sheet } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { usePeriod, useSaveOpenings } from '@/features/monthly-report/api';
import { QtyRow } from '@/features/shift-entry/QtyRow';
import { useSaveWarehouseDay, useWarehouseDay } from '@/features/warehouse/api';
import { useCreateReceipt, useDeleteReceipt, useReceipts, useUpdateReceipt } from '@/features/warehouse/receiptsApi';
import { useServerForm, type QtyGroup } from '@/hooks/useServerForm';
import { useCatalog, useSettings } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, daysInMonth, formatDateShort, isoDate, todayYmd, type YearMonth } from '@/lib/dates';
import { formatNumber, formatPacks, isValidDecimalInput, parseDecimal, toInputString } from '@/lib/format';
import { buildPatch, numericValue } from '@/lib/qtyForm';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import type { PeriodDto, ProductDto, RawMaterialDto, ReceiptDto, ReceiptInput, WarehouseDayDto } from '@/lib/types';

type Tab = 'receipts' | 'daily' | 'openings';

/** Internal bookkeeping of the raw-material warehouse: receipts, the day's intake / sales and the month's opening balances. */
export default function WarehouseScreen() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('receipts');
  return (
    <>
      <Stack.Screen options={{ title: t('wh.title') }} />
      <View style={{ padding: 16, paddingBottom: 0 }}>
        <Segmented
          value={tab}
          options={[
            { value: 'receipts', label: t('wh.tabReceipts') },
            { value: 'daily', label: t('wh.tabDaily') },
            { value: 'openings', label: t('wh.tabOpenings') },
          ]}
          onChange={setTab}
        />
      </View>
      {tab === 'receipts' ? <ReceiptsTab /> : null}
      {tab === 'daily' ? <DailyTab /> : null}
      {tab === 'openings' ? <OpeningsTab /> : null}
    </>
  );
}

function ReceiptsTab() {
  const t = useT();
  const palette = usePalette();
  const { canEditReceipts } = useAuth();
  const catalog = useCatalog();
  const [ym, setYm] = useState(currentYearMonth);
  const [sheet, setSheet] = useState<{ receipt: ReceiptDto | null } | null>(null);
  const from = isoDate(ym.year, ym.month, 1);
  const to = isoDate(ym.year, ym.month, daysInMonth(ym.year, ym.month));
  const receipts = useReceipts({ from, to });
  const remove = useDeleteReceipt();
  const raws = (catalog.data?.raws ?? []).filter((r) => r.active && r.trackStock);
  const rawById = new Map((catalog.data?.raws ?? []).map((r) => [r.id, r]));
  const data = receipts.data;
  const locked = new Set(data?.lockedMonths ?? []).has(`${ym.year}-${String(ym.month).padStart(2, '0')}`);
  const canWrite = canEditReceipts && !locked;

  const askDelete = (r: ReceiptDto) => {
    const raw = rawById.get(r.item);
    confirmAction({
      title: t('wh.rp.deleteTitle'),
      message: t('wh.rp.deleteDescription', { date: formatDateShort(r.date), item: raw?.name ?? '', qty: `${formatNumber(r.acceptedQty, 3)} ${raw?.unit ?? ''}`, supplier: r.supplier }),
      confirmLabel: t('act.delete'),
      onConfirm: () => remove.mutate(r.id, { onSuccess: () => toast.success(t('wh.rp.deleted')), onError: (e) => toast.error(errorMessage(e)) }),
    });
  };

  return (
    <Screen onRefresh={() => receipts.refetch()}>
      <MonthBar value={ym} onChange={setYm} />
      {locked ? <Notice tone="warning">{t('wh.monthLocked')}</Notice> : null}
      {canWrite ? <Button icon="add" label={t('wh.rp.add')} onPress={() => setSheet({ receipt: null })} block /> : null}
      {receipts.isPending ? <Loading /> : null}
      {receipts.isError && !data ? <ErrorState error={receipts.error} onRetry={() => void receipts.refetch()} /> : null}
      {data && data.rows.length === 0 ? <EmptyState icon="cube-outline" title={t('wh.rp.empty')} hint={t('wh.rp.emptyHint')} /> : null}
      {[...(data?.rows ?? [])]
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .map((r) => {
          const raw = rawById.get(r.item);
          const diff = r.acceptedQty - r.invoiceQty;
          return (
            <Card key={r.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AppText style={{ fontWeight: '600', flex: 1 }}>{raw?.name ?? '—'}</AppText>
                <AppText variant="number">
                  {formatNumber(r.acceptedQty, 3)} {raw?.unit}
                </AppText>
              </View>
              <AppText variant="caption" tone="muted">
                {formatDateShort(r.date)} · {r.supplier}
                {r.wagons !== null ? ` · ${r.wagons} ${t('wh.rc.wagons').toLowerCase()}` : ''}
              </AppText>
              {diff !== 0 ? <Badge tone={diff < 0 ? 'danger' : 'warning'} label={`${t('wh.rc.diff')} ${formatNumber(diff, 3)}`} /> : null}
              {r.note ? (
                <AppText variant="caption" tone="muted">
                  {r.note}
                </AppText>
              ) : null}
              {canWrite ? (
                <View style={{ flexDirection: 'row', gap: 16, paddingTop: 4 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('act.edit')} hitSlop={10} onPress={() => setSheet({ receipt: r })}>
                    <Ionicons name="create-outline" size={22} color={palette.text} />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('act.delete')} hitSlop={10} onPress={() => askDelete(r)}>
                    <Ionicons name="trash-outline" size={22} color={palette.danger} />
                  </Pressable>
                </View>
              ) : null}
            </Card>
          );
        })}
      {sheet ? <ReceiptSheet receipt={sheet.receipt} defaultDate={todayYmd()} raws={raws} suppliers={data?.suppliers ?? []} onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}

function ReceiptSheet({ receipt, defaultDate, raws, suppliers, onClose }: { receipt: ReceiptDto | null; defaultDate: string; raws: RawMaterialDto[]; suppliers: string[]; onClose: () => void }) {
  const t = useT();
  const [date, setDate] = useState(receipt?.date ?? defaultDate);
  const [item, setItem] = useState(receipt?.item ?? '');
  const [invoice, setInvoice] = useState(receipt ? toInputString(receipt.invoiceQty) : '');
  const [accepted, setAccepted] = useState(receipt ? toInputString(receipt.acceptedQty) : '');
  // Until the accepted quantity is typed by hand it follows the delivery note (they usually match).
  const [acceptedTouched, setAcceptedTouched] = useState(receipt !== null);
  const [supplier, setSupplier] = useState(receipt?.supplier ?? '');
  const [wagons, setWagons] = useState(receipt?.wagons != null ? String(receipt.wagons) : '');
  const [note, setNote] = useState(receipt?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateReceipt();
  const update = useUpdateReceipt();
  const unit = raws.find((r) => r.id === item)?.unit ?? '';
  const invoiceValue = parseDecimal(invoice);
  const acceptedValue = acceptedTouched ? parseDecimal(accepted) : invoiceValue;
  const matches = supplier.trim() === '' ? [] : suppliers.filter((s) => s.toLowerCase().includes(supplier.trim().toLowerCase()) && s !== supplier).slice(0, 4);

  const submit = () => {
    const next: Record<string, string> = {};
    if (!item) next.item = t('wh.rc.pickItem');
    if (invoiceValue === null) next.invoice = t('wh.rc.errQty');
    if (acceptedValue === null) next.accepted = t('wh.rc.errQty');
    if (!supplier.trim()) next.supplier = t('wh.rc.errSupplier');
    const wagonCount = wagons.trim() === '' ? null : Number(wagons);
    if (wagonCount !== null && (!Number.isInteger(wagonCount) || wagonCount < 0)) next.wagons = t('field.err.int');
    setErrors(next);
    if (Object.keys(next).length > 0 || invoiceValue === null || acceptedValue === null) return;
    const input: ReceiptInput = { date, item, invoiceQty: invoiceValue, acceptedQty: acceptedValue, supplier: supplier.trim(), wagons: wagonCount, note: note.trim() };
    const options = {
      onSuccess: () => {
        toast.success(receipt ? t('wh.rc.updated') : t('wh.rc.saved'));
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (receipt) update.mutate({ id: receipt.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <Sheet
      visible
      title={receipt ? t('wh.rc.edit') : t('wh.rc.new')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('wh.rc.description')}</AppText>
      <DayBar value={date} onChange={setDate} />
      <Select label={t('wh.rc.item')} value={item || null} options={raws.map((r) => ({ value: r.id, label: r.name, hint: r.unit }))} onChange={setItem} placeholder={t('wh.rc.pickItem')} />
      {errors.item ? (
        <AppText variant="caption" tone="danger">
          {errors.item}
        </AppText>
      ) : null}
      <Field label={t('wh.rc.supplier')} value={supplier} onChangeText={setSupplier} error={errors.supplier} />
      {matches.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {matches.map((s) => (
            <Pressable key={s} accessibilityRole="button" onPress={() => setSupplier(s)}>
              <Badge label={s} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field
        label={`${t('wh.rc.invoiceQty')}${unit ? `, ${unit}` : ''}`}
        value={invoice}
        onChangeText={(v) => {
          if (!isValidDecimalInput(v)) return;
          setInvoice(v);
          if (!acceptedTouched) setAccepted(v);
        }}
        keyboardType="decimal-pad"
        error={errors.invoice}
      />
      <Field
        label={`${t('wh.rc.acceptedQty')}${unit ? `, ${unit}` : ''}`}
        value={accepted}
        onChangeText={(v) => {
          if (!isValidDecimalInput(v)) return;
          setAccepted(v);
          setAcceptedTouched(true);
        }}
        keyboardType="decimal-pad"
        error={errors.accepted}
      />
      <Field label={t('wh.rc.wagons')} value={wagons} onChangeText={(v) => /^\d*$/.test(v) && setWagons(v)} keyboardType="number-pad" error={errors.wagons} />
      <AppText variant="caption" tone="muted">
        {t('wh.rc.wagonsHelp')}
      </AppText>
      <Field label={t('col.note')} value={note} onChangeText={setNote} multiline />
    </Sheet>
  );
}

function DailyTab() {
  const t = useT();
  const catalog = useCatalog();
  const settings = useSettings();
  const [date, setDate] = useState(todayYmd);
  const day = useWarehouseDay(date);
  const raws = (catalog.data?.raws ?? []).filter((r) => r.active && r.trackStock);
  const products = (catalog.data?.products ?? []).filter((p) => p.active && !p.testOnly);
  const error = catalog.error ?? day.error;
  const header = (
    <View style={{ gap: 12 }}>
      <DayBar value={date} onChange={setDate} />
      {day.data?.locked ? <Notice tone="warning">{t('wh.monthLocked')}</Notice> : null}
    </View>
  );

  if (error || !day.data || !catalog.data) {
    return (
      <Screen onRefresh={() => Promise.all([day.refetch(), catalog.refetch()])}>
        {header}
        {!error ? <Loading /> : <ErrorState error={error} onRetry={() => void Promise.all([catalog.refetch(), day.refetch()])} />}
      </Screen>
    );
  }
  return (
    <DailyForm
      key={day.data.date}
      day={day.data}
      raws={raws}
      products={products}
      rawHeader={settings.data?.warehouse.rawHeader ?? ''}
      productHeader={settings.data?.warehouse.productHeader ?? ''}
      header={header}
      onRefresh={() => Promise.all([day.refetch(), catalog.refetch()])}
    />
  );
}

type DailyKey = 'raw' | 'sale';

function DailyForm({ day, raws, products, rawHeader, productHeader, header, onRefresh }: { day: WarehouseDayDto; raws: RawMaterialDto[]; products: ProductDto[]; rawHeader: string; productHeader: string; header: React.ReactNode; onRefresh: () => Promise<unknown> }) {
  const t = useT();
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const groups: Record<DailyKey, QtyGroup<WarehouseDayDto>> = {
    raw: { ids: rawIds, pick: (d) => d.raw_in },
    sale: { ids: productIds, pick: (d) => d.product_sale },
  };
  const form = useServerForm(day, groups);
  const save = useSaveWarehouseDay();
  const { can, canEditWarehouse } = useAuth();
  const readOnly = day.locked || !canEditWarehouse;
  // The sales column stays the superadmin's: the warehouse manager's save leaves it alone (the server ignores it too).
  const salesReadOnly = readOnly || !can('warehouse.productSales', 'update');
  const isDirty = !readOnly && form.isDirty;
  const soldPacks = productIds.reduce((acc, id) => acc + numericValue(form.values.sale, id), 0);

  const submit = () =>
    save.mutate(
      { date: day.date, raw_in: buildPatch(form.values.raw, rawIds), product_sale: can('warehouse.productSales', 'update') ? buildPatch(form.values.sale, productIds) : {} },
      { onSuccess: () => toast.success(t('wh.daily.saved')), onError: (e) => toast.error(errorMessage(e)) },
    );

  const footer = readOnly ? undefined : (
    <View style={{ gap: 8 }}>
      <AppText variant="label" style={{ textAlign: 'center' }}>
        {t('wh.daily.summary', { packs: formatPacks(soldPacks) })}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {isDirty ? <Button kind="secondary" label={t('common.cancel')} onPress={() => form.reset()} style={{ flex: 1 }} /> : null}
        <Button label={t('save.save')} icon="checkmark" onPress={submit} disabled={!isDirty} loading={save.isPending} style={{ flex: 2 }} />
      </View>
    </View>
  );

  return (
    <Screen onRefresh={onRefresh} footer={footer}>
      {header}
      {form.hasRemoteChange ? <Notice tone="warning">{t('wh.daily.remote')}</Notice> : null}
      <SectionTitle>{t('wh.daily.rawTitle')}</SectionTitle>
      <AppText variant="caption" tone="muted">
        {rawHeader || t('wh.daily.rawHeader')}
      </AppText>
      <Card flush>
        {raws.length === 0 ? (
          <View style={{ padding: 16 }}>
            <AppText tone="muted">{t('wh.daily.rawEmpty')}</AppText>
          </View>
        ) : null}
        {raws.map((r) => {
          const fromJournal = day.receipted.includes(r.id);
          return <QtyRow key={r.id} name={r.name} meta={fromJournal ? t('wh.daily.fromJournal') : t('entry.unitLine', { unit: r.unit })} unit={r.unit} value={form.values.raw[r.id] ?? ''} onChange={(v) => form.setValue('raw', r.id, v)} readOnly={readOnly || fromJournal} />;
        })}
      </Card>
      <SectionTitle>{t('wh.daily.saleTitle')}</SectionTitle>
      <AppText variant="caption" tone="muted">
        {productHeader || t('wh.daily.saleHeader')}
      </AppText>
      <Card flush>
        {products.map((p) => (
          <QtyRow key={p.id} name={p.name} meta={t('wh.perPack', { count: p.perPack })} unit={t('unit.pack')} value={form.values.sale[p.id] ?? ''} onChange={(v) => form.setValue('sale', p.id, v)} readOnly={salesReadOnly} />
        ))}
      </Card>
    </Screen>
  );
}

function OpeningsTab() {
  const catalog = useCatalog();
  const [ym, setYm] = useState(currentYearMonth);
  const period = usePeriod(ym);
  const raws = (catalog.data?.raws ?? []).filter((r) => r.active && r.trackStock);
  const products = (catalog.data?.products ?? []).filter((p) => p.active && !p.testOnly);
  const error = catalog.error ?? period.error;

  if (error || !period.data || !catalog.data) {
    return (
      <Screen onRefresh={() => Promise.all([period.refetch(), catalog.refetch()])}>
        <MonthBar value={ym} onChange={setYm} />
        {!error ? <Loading /> : <ErrorState error={error} onRetry={() => void Promise.all([catalog.refetch(), period.refetch()])} />}
      </Screen>
    );
  }
  return <OpeningsForm key={`${ym.year}-${ym.month}`} ym={ym} onYmChange={setYm} period={period.data} raws={raws} products={products} onRefresh={() => Promise.all([period.refetch(), catalog.refetch()])} />;
}

type OpenKey = 'raw' | 'product';

function OpeningsForm({ ym, onYmChange, period, raws, products, onRefresh }: { ym: YearMonth; onYmChange: (ym: YearMonth) => void; period: PeriodDto; raws: RawMaterialDto[]; products: ProductDto[]; onRefresh: () => Promise<unknown> }) {
  const t = useT();
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  // Overrides: a typed 0 is a real value, so zeroIsEmpty is off.
  const groups: Record<OpenKey, QtyGroup<PeriodDto>> = {
    raw: { ids: rawIds, pick: (p) => p.rawOpening, zeroIsEmpty: false },
    product: { ids: productIds, pick: (p) => p.productOpening, zeroIsEmpty: false },
  };
  const form = useServerForm(period, groups);
  const save = useSaveOpenings();
  const { can } = useAuth();
  const readOnly = period.locked || !can('openings', 'update');
  const isDirty = !readOnly && form.isDirty;

  const submit = () =>
    save.mutate(
      { ...ym, rawOpening: buildPatch(form.values.raw, rawIds, false), productOpening: buildPatch(form.values.product, productIds, false) },
      { onSuccess: () => toast.success(t('wh.open.saved')), onError: (e) => toast.error(errorMessage(e)) },
    );

  const footer = readOnly ? undefined : (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {isDirty ? <Button kind="secondary" label={t('common.cancel')} onPress={() => form.reset()} style={{ flex: 1 }} /> : null}
      <Button label={t('wh.open.save')} icon="checkmark" onPress={submit} disabled={!isDirty} loading={save.isPending} style={{ flex: 2 }} />
    </View>
  );

  const rows = (group: OpenKey, items: { id: string; name: string; unit: string }[], auto: Record<string, number>) =>
    items.map((item) => {
      const overridden = (form.values[group][item.id] ?? '') !== '';
      return (
        <QtyRow
          key={item.id}
          name={item.name}
          meta={`${t('wh.open.auto')}: ${formatNumber(auto[item.id] ?? 0, 3)}${overridden ? ' ✎' : ''}`}
          unit={item.unit}
          value={form.values[group][item.id] ?? ''}
          onChange={(v) => form.setValue(group, item.id, v)}
          readOnly={readOnly}
          allowNegative
          placeholder={t('wh.open.placeholder')}
        />
      );
    });

  return (
    <Screen onRefresh={onRefresh} footer={footer}>
      <MonthBar value={ym} onChange={onYmChange} />
      {period.locked ? <Notice tone="warning">{t('wh.monthLocked')}</Notice> : null}
      {form.hasRemoteChange ? <Notice tone="warning">{t('wh.open.remote')}</Notice> : null}
      <SectionTitle>{t('wh.open.raw')}</SectionTitle>
      <Card flush>{rows('raw', raws, period.rawOpeningAuto)}</Card>
      <SectionTitle>{t('wh.open.product')}</SectionTitle>
      <Card flush>{rows('product', products.map((p) => ({ id: p.id, name: p.name, unit: t('unit.pack') })), period.productOpeningAuto)}</Card>
    </Screen>
  );
}
