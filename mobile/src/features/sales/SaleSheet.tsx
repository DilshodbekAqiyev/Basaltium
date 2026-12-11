import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, DayBar, Field, Select, Sheet } from '@/components/ui';
import { SuggestField } from '@/components/ui/SuggestField';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, isValidDecimalInput, parseDecimal, toInputString } from '@/lib/format';
import { radius, usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import type { ProductDto, SaleDto, SaleInput, SaleMetaDto } from '@/lib/types';
import { useCreateSale, useUpdateSale } from './api';

interface Props {
  /** null: a new sale. */
  sale: SaleDto | null;
  defaultDate: string;
  meta: SaleMetaDto;
  onClose: () => void;
}

interface LineForm {
  key: number;
  product: string;
  packs: string;
  price: string;
}

const EMPTY_LINE = { product: '', packs: '', price: '' };

/** Volume (m³) and weight (t) of a line, the same way the server and the nakladnoy count them. */
function lineFigures(product: ProductDto | undefined, packs: number | null): { m3: number; tons: number } | null {
  if (!product || packs === null) return null;
  const m3 = (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
  return { m3, tons: (m3 * product.density) / 1000 };
}

/** New or edited nakladnoy. Mounted only while open, so its state starts fresh for every sale. */
export function SaleSheet({ sale, defaultDate, meta, onClose }: Props) {
  const t = useT();
  const palette = usePalette();
  const [date, setDate] = useState(sale?.date ?? defaultDate);
  // A new nakladnoy starts with the seller of the last one, so it is written once and kept for the next ones.
  const [sellerName, setSellerName] = useState(sale?.sellerName ?? meta.seller.name);
  const [sellerAddress, setSellerAddress] = useState(sale?.sellerAddress ?? meta.seller.address);
  const [customer, setCustomer] = useState(sale?.customer ?? '');
  const [customerAddress, setCustomerAddress] = useState(sale?.customerAddress ?? '');
  const [transport, setTransport] = useState(sale?.transport ?? '');
  const [vehicle, setVehicle] = useState(sale?.vehicle ?? '');
  const [driver, setDriver] = useState(sale?.driver ?? '');
  const [driverPhone, setDriverPhone] = useState(sale?.driverPhone ?? '');
  const [guard, setGuard] = useState(sale?.guard ?? '');
  const [receiver, setReceiver] = useState(sale?.receiver ?? '');
  const [handedBy, setHandedBy] = useState(sale?.handedBy ?? meta.defaultKeeper);
  const [note, setNote] = useState(sale?.note ?? '');
  const [lines, setLines] = useState<LineForm[]>(() =>
    sale ? sale.lines.map((l, i) => ({ key: i, product: l.product, packs: toInputString(l.packs), price: toInputString(l.price) })) : [{ key: 0, ...EMPTY_LINE }],
  );
  const [nextKey, setNextKey] = useState(sale ? sale.lines.length : 1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateSale();
  const update = useUpdateSale();
  const pending = create.isPending || update.isPending;

  const productById = new Map(meta.products.map((p) => [p.id, p]));
  const lookups = meta.lookups;
  const figures = lines.map((l) => lineFigures(productById.get(l.product), parseDecimal(l.packs)));
  const totalM3 = figures.reduce((acc, f) => acc + (f?.m3 ?? 0), 0);
  const totalTons = figures.reduce((acc, f) => acc + (f?.tons ?? 0), 0);

  const patchLine = (key: number, patch: Partial<LineForm>) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addLine = () => {
    setLines((prev) => [...prev, { key: nextKey, ...EMPTY_LINE }]);
    setNextKey((k) => k + 1);
  };

  const validate = (): SaleInput | null => {
    const next: Record<string, string> = {};
    if (!customer.trim()) next.customer = t('sale.dlg.errCustomer');
    const input: SaleInput['lines'] = [];
    const seen = new Set<string>();
    lines.forEach((l) => {
      const packs = parseDecimal(l.packs);
      const price = l.price.trim() === '' ? null : parseDecimal(l.price);
      if (!l.product) next[`product-${l.key}`] = t('sale.dlg.errProduct');
      else if (seen.has(l.product)) next[`product-${l.key}`] = t('sale.dlg.errDuplicate');
      if (packs === null || !Number.isInteger(packs) || packs < 1) next[`packs-${l.key}`] = t('field.err.int');
      if (l.price.trim() !== '' && price === null) next[`price-${l.key}`] = t('field.err.number');
      seen.add(l.product);
      if (l.product && packs !== null) input.push({ product: l.product, packs, price });
    });
    setErrors(next);
    if (Object.keys(next).length > 0) return null;
    return {
      date,
      sellerName: sellerName.trim(),
      sellerAddress: sellerAddress.trim(),
      customer: customer.trim(),
      customerAddress: customerAddress.trim(),
      transport: transport.trim(),
      vehicle: vehicle.trim(),
      driver: driver.trim(),
      driverPhone: driverPhone.trim(),
      guard: guard.trim(),
      receiver: receiver.trim(),
      handedBy: handedBy.trim(),
      note: note.trim(),
      lines: input,
    };
  };

  const submit = () => {
    const input = validate();
    if (!input) return;
    const options = {
      onSuccess: () => {
        toast.success(sale ? t('sale.dlg.updated') : t('sale.dlg.saved'));
        onClose();
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (sale) update.mutate({ id: sale.id, input }, options);
    else create.mutate(input, options);
  };

  const productOptions = meta.products.map((p) => ({ value: p.id, label: p.name, hint: `${p.perPack} ${t('unit.pcs')}` }));

  return (
    <Sheet
      visible
      title={sale ? t('sale.dlg.titleEdit', { number: sale.number }) : t('sale.dlg.titleNew')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={styles.flex} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={pending} style={styles.flex} />
        </>
      }
    >
      <DayBar value={date} onChange={setDate} />
      <SuggestField label={t('sale.dlg.seller')} value={sellerName} onChange={setSellerName} options={lookups.seller} onMatch={setSellerAddress} />
      <SuggestField label={t('sale.dlg.sellerAddress')} value={sellerAddress} onChange={setSellerAddress} options={[]} />
      <SuggestField label={t('sale.dlg.customer')} value={customer} onChange={setCustomer} options={lookups.customer} onMatch={setCustomerAddress} error={errors.customer} />
      <SuggestField label={t('sale.dlg.address')} value={customerAddress} onChange={setCustomerAddress} options={[]} />

      <AppText variant="heading">{t('sale.dlg.products')}</AppText>
      {lines.map((line, index) => {
        const figure = figures[index];
        return (
          <Card key={line.key} style={{ gap: 12 }}>
            <Select value={line.product || null} options={productOptions} onChange={(value) => patchLine(line.key, { product: value })} placeholder={t('sale.dlg.errProduct')} />
            {errors[`product-${line.key}`] ? (
              <AppText variant="caption" tone="danger">
                {errors[`product-${line.key}`]}
              </AppText>
            ) : null}
            <View style={styles.pair}>
              <Field
                style={styles.flex}
                label={t('col.packs')}
                value={line.packs}
                keyboardType="number-pad"
                onChangeText={(v) => isValidDecimalInput(v) && patchLine(line.key, { packs: v })}
                error={errors[`packs-${line.key}`]}
              />
              <Field
                style={styles.flex}
                label={t('sale.dlg.price')}
                value={line.price}
                keyboardType="decimal-pad"
                onChangeText={(v) => isValidDecimalInput(v) && patchLine(line.key, { price: v })}
                error={errors[`price-${line.key}`]}
              />
            </View>
            <View style={styles.lineFoot}>
              <AppText variant="caption" tone="muted">
                {figure ? t('sale.dlg.lineFigures', { m3: formatNumber(figure.m3, 3, 3), tons: formatNumber(figure.tons, 3) }) : ' '}
              </AppText>
              {lines.length > 1 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('sale.dlg.removeLine')}
                  hitSlop={10}
                  onPress={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                >
                  <Ionicons name="trash-outline" size={22} color={palette.danger} />
                </Pressable>
              ) : null}
            </View>
          </Card>
        );
      })}
      {lines.length < meta.maxLines ? <Button kind="secondary" icon="add" label={t('sale.dlg.addProduct')} onPress={addLine} block /> : null}
      <View style={[styles.total, { backgroundColor: palette.accent }]}>
        <AppText variant="heading">{t('sale.dlg.total', { m3: formatNumber(totalM3, 3, 3), tons: formatNumber(totalTons, 3) })}</AppText>
      </View>

      <SuggestField label={t('sale.dlg.transport')} value={transport} onChange={setTransport} options={lookups.transport} />
      <SuggestField label={t('sale.dlg.vehicle')} value={vehicle} onChange={setVehicle} options={lookups.vehicle} />
      <SuggestField label={t('sale.dlg.driver')} value={driver} onChange={setDriver} options={lookups.driver} onMatch={setDriverPhone} />
      <Field label={t('sale.dlg.phone')} value={driverPhone} onChangeText={setDriverPhone} keyboardType="phone-pad" />
      <SuggestField label={t('sale.dlg.guard')} value={guard} onChange={setGuard} options={lookups.guard} />
      <SuggestField label={t('sale.dlg.receiver')} value={receiver} onChange={setReceiver} options={lookups.receiver} />
      <SuggestField label={t('sale.dlg.keeper')} value={handedBy} onChange={setHandedBy} options={lookups.keeper} />
      <Field label={t('col.note')} value={note} onChangeText={setNote} multiline />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: 12 },
  lineFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { borderRadius: radius.md, padding: 14, alignItems: 'center' },
});
