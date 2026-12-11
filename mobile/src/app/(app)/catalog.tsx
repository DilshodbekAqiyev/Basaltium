import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, ErrorState, Field, Loading, Screen, Segmented, Select, Sheet, Toggle } from '@/components/ui';
import { useCreateItem, useUpdateItem } from '@/features/catalog/api';
import { productM3, productTons } from '@/features/shift-entry/calc';
import { useCatalog } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import type { MessageKey } from '@/i18n/messages';
import { errorMessage } from '@/lib/api';
import { formatNumber, isValidDecimalInput, parseDecimal, toInputString } from '@/lib/format';
import { DAILY_SECTION_LABELS, NORM_DISPLAY_LABELS, PRODUCT_SECTION_LABELS, RAW_SECTION_LABELS } from '@/lib/labels';
import { toast } from '@/lib/toast';
import { MAX_ALLOCATION_COLUMNS, type DailySection, type NormDisplay, type ProductDto, type ProductInput, type ProductSection, type RawMaterialDto, type RawMaterialInput, type RawSection } from '@/lib/types';

const SAME = 'same';
const nextOrder = (items: { order: number }[]): number => items.reduce((max, i) => Math.max(max, i.order), 0) + 1;

/** Raw materials and finished-goods grades: add, edit, switch off. */
export default function CatalogScreen() {
  const t = useT();
  const catalog = useCatalog();
  const [tab, setTab] = useState<'raws' | 'products'>('raws');
  const [raw, setRaw] = useState<{ item: RawMaterialDto | null } | null>(null);
  const [product, setProduct] = useState<{ item: ProductDto | null } | null>(null);
  const raws = catalog.data?.raws ?? [];
  const products = catalog.data?.products ?? [];
  const allocated = raws.filter((r) => r.allocate && r.active).length;

  return (
    <Screen onRefresh={() => catalog.refetch()}>
      <Stack.Screen options={{ title: t('cat.title') }} />
      <Segmented
        value={tab}
        options={[
          { value: 'raws', label: t('cat.tabRaws', { count: raws.length }) },
          { value: 'products', label: t('cat.tabProducts', { count: products.length }) },
        ]}
        onChange={setTab}
      />
      <Button icon="add" label={tab === 'raws' ? t('cat.addRaw') : t('cat.addProduct')} onPress={() => (tab === 'raws' ? setRaw({ item: null }) : setProduct({ item: null }))} block />
      {tab === 'raws' ? <Badge tone={allocated >= MAX_ALLOCATION_COLUMNS ? 'danger' : 'success'} label={t('cat.allocated', { count: allocated, max: MAX_ALLOCATION_COLUMNS })} /> : null}
      {catalog.isPending ? <Loading /> : null}
      {catalog.isError && !catalog.data ? <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} /> : null}

      {tab === 'raws'
        ? raws.map((r) => (
            <Pressable key={r.id} accessibilityRole="button" onPress={() => setRaw({ item: r })}>
              <Card style={[{ gap: 4 }, !r.active && { opacity: 0.5 }]}>
                <AppText style={{ fontWeight: '600' }}>{r.name}</AppText>
                <AppText variant="caption" tone="muted">
                  {RAW_SECTION_LABELS[r.section]} · {r.unit}
                  {r.normDisplay === 'number' && r.norm !== null ? ` · ${t('cat.colNorm')} ${formatNumber(r.norm, 3)}` : ''}
                  {r.trackStock ? ` · ${t('cat.colWarehouse')}` : ''}
                </AppText>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {r.allocate ? <Badge label={t('cat.badge.allocate')} /> : null}
                  {r.excludeFromSubtotal ? <Badge label={t('cat.badge.noSubtotal')} /> : null}
                  {r.hiddenInExport ? <Badge label={t('cat.badge.hidden')} /> : null}
                </View>
              </Card>
            </Pressable>
          ))
        : products.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" onPress={() => setProduct({ item: p })}>
              <Card style={[{ gap: 4 }, !p.active && { opacity: 0.5 }]}>
                <AppText style={{ fontWeight: '600' }}>{p.name}</AppText>
                <AppText variant="caption" tone="muted">
                  {PRODUCT_SECTION_LABELS[p.section]} · {p.length}×{p.width}×{p.thickness} · {t('cat.colDensity')} {p.density} · {t('cat.colPerPack')} {p.perPack}
                </AppText>
              </Card>
            </Pressable>
          ))}

      {raw ? <RawSheet item={raw.item} nextOrder={nextOrder(raws)} allocatedCount={allocated} onClose={() => setRaw(null)} /> : null}
      {product ? <ProductSheet item={product.item} nextOrder={nextOrder(products)} onClose={() => setProduct(null)} /> : null}
    </Screen>
  );
}

const EMPTY_RAW: RawMaterialInput = {
  name: '',
  unit: 'кг',
  section: 'chemical',
  dailySection: null,
  order: 0,
  norm: null,
  normDisplay: 'number',
  perTonDisplay: 'number',
  trackStock: true,
  excludeFromSubtotal: false,
  allocate: false,
  hiddenInExport: false,
  active: true,
};

function RawSheet({ item, nextOrder: order, allocatedCount, onClose }: { item: RawMaterialDto | null; nextOrder: number; allocatedCount: number; onClose: () => void }) {
  const t = useT();
  const [form, setForm] = useState<RawMaterialInput>(() => (item ? { ...item } : { ...EMPTY_RAW, order }));
  const [normText, setNormText] = useState(() => toInputString(item?.norm));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateItem('raws');
  const update = useUpdateItem('raws');
  const allocationFull = !item?.allocate && allocatedCount >= MAX_ALLOCATION_COLUMNS;
  const set = <K extends keyof RawMaterialInput>(key: K, value: RawMaterialInput[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const submit = () => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = t('cat.raw.errName');
    if (!form.unit.trim()) next.unit = t('cat.raw.errUnit');
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const body: RawMaterialInput = { ...form, name: form.name.trim(), unit: form.unit.trim(), norm: parseDecimal(normText) };
    const options = {
      onSuccess: () => {
        toast.success(item ? t('cat.raw.updated') : t('cat.raw.added'));
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (item) update.mutate({ id: item.id, patch: body }, options);
    else create.mutate(body, options);
  };

  return (
    <Sheet
      visible
      title={item ? t('cat.raw.titleEdit') : t('cat.raw.titleNew')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <Field label={t('cat.raw.name')} value={form.name} onChangeText={(v) => set('name', v)} error={errors.name} />
      <Field label={t('cat.raw.unit')} value={form.unit} onChangeText={(v) => set('unit', v)} error={errors.unit} />
      <Select label={t('cat.section')} value={form.section} options={(Object.keys(RAW_SECTION_LABELS) as RawSection[]).map((s) => ({ value: s, label: RAW_SECTION_LABELS[s] }))} onChange={(v) => set('section', v)} />
      <Select
        label={t('cat.raw.dailySection')}
        value={form.dailySection ?? SAME}
        options={[{ value: SAME, label: t('cat.raw.sameAsSection') }, ...(Object.keys(DAILY_SECTION_LABELS) as DailySection[]).map((s) => ({ value: s as string, label: DAILY_SECTION_LABELS[s] }))]}
        onChange={(v) => set('dailySection', v === SAME ? null : (v as DailySection))}
      />
      <Field label={t('cat.raw.norm')} value={normText} onChangeText={(v) => isValidDecimalInput(v) && setNormText(v)} keyboardType="decimal-pad" />
      <Select label={t('cat.raw.normDisplay')} value={form.normDisplay} options={(Object.keys(NORM_DISPLAY_LABELS) as NormDisplay[]).map((d) => ({ value: d, label: NORM_DISPLAY_LABELS[d] }))} onChange={(v) => set('normDisplay', v)} />
      <Select label={t('cat.raw.perTonDisplay')} value={form.perTonDisplay} options={(Object.keys(NORM_DISPLAY_LABELS) as NormDisplay[]).map((d) => ({ value: d, label: NORM_DISPLAY_LABELS[d] }))} onChange={(v) => set('perTonDisplay', v)} />
      <Toggle label={t('cat.raw.trackStock')} help={t('cat.raw.trackStockHelp')} value={form.trackStock} onChange={(v) => set('trackStock', v)} />
      <Toggle label={t('cat.raw.allocate')} help={t('cat.raw.allocateHelp', { count: allocatedCount, max: MAX_ALLOCATION_COLUMNS })} value={form.allocate} disabled={allocationFull} onChange={(v) => set('allocate', v)} />
      <Toggle label={t('cat.raw.exclude')} help={t('cat.raw.excludeHelp')} value={form.excludeFromSubtotal} onChange={(v) => set('excludeFromSubtotal', v)} />
      <Toggle label={t('cat.raw.hidden')} help={t('cat.raw.hiddenHelp')} value={form.hiddenInExport} onChange={(v) => set('hiddenInExport', v)} />
      <Toggle label={t('cat.active')} help={t('cat.raw.activeHelp')} value={form.active} onChange={(v) => set('active', v)} />
    </Sheet>
  );
}

type NumericKey = 'length' | 'width' | 'thickness' | 'density' | 'perPack';
const NUMERIC_KEYS: NumericKey[] = ['length', 'width', 'thickness', 'density', 'perPack'];

function ProductSheet({ item, nextOrder: order, onClose }: { item: ProductDto | null; nextOrder: number; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(item?.name ?? '');
  const [section, setSection] = useState<ProductSection>(item?.section ?? 'main');
  const [active, setActive] = useState(item?.active ?? true);
  const [numbers, setNumbers] = useState<Record<NumericKey, string>>(() => ({
    length: toInputString(item?.length ?? 1200),
    width: toInputString(item?.width ?? 600),
    thickness: toInputString(item?.thickness ?? 50),
    density: toInputString(item?.density),
    perPack: toInputString(item?.perPack),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateItem('products');
  const update = useUpdateItem('products');
  const parsed = Object.fromEntries(NUMERIC_KEYS.map((k) => [k, parseDecimal(numbers[k])])) as Record<NumericKey, number | null>;
  const complete = NUMERIC_KEYS.every((k) => parsed[k] !== null && (parsed[k] as number) > 0);
  const preview = complete ? ({ ...(parsed as Record<NumericKey, number>) } as ProductDto) : null;

  const submit = () => {
    const next: Record<string, string> = {};
    for (const k of NUMERIC_KEYS) {
      const label = t(`cat.prod.l.${k}` as MessageKey);
      if (parsed[k] === null) next[k] = t('cat.prod.errRequired', { label });
      else if ((parsed[k] as number) <= 0) next[k] = t('cat.prod.errPositive', { label });
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const body: ProductInput = { ...(parsed as Record<NumericKey, number>), name: name.trim() || undefined, section, active, order: item?.order ?? order };
    const options = {
      onSuccess: () => {
        toast.success(item ? t('cat.prod.updated') : t('cat.prod.added'));
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (item) update.mutate({ id: item.id, patch: body }, options);
    else create.mutate(body, options);
  };

  return (
    <Sheet
      visible
      title={item ? t('cat.prod.titleEdit') : t('cat.prod.titleNew')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <Field label={t('cat.prod.name')} value={name} onChangeText={setName} placeholder={t('cat.prod.autoName')} />
      {NUMERIC_KEYS.map((k) => (
        <Field key={k} label={t(`cat.prod.l.${k}` as MessageKey)} value={numbers[k]} onChangeText={(v) => isValidDecimalInput(v) && setNumbers((prev) => ({ ...prev, [k]: v }))} keyboardType="decimal-pad" error={errors[k]} />
      ))}
      <Select label={t('cat.section')} value={section} options={(Object.keys(PRODUCT_SECTION_LABELS) as ProductSection[]).map((s) => ({ value: s, label: PRODUCT_SECTION_LABELS[s] }))} onChange={setSection} />
      <Toggle label={t('cat.active')} help={t('cat.prod.activeHelp')} value={active} onChange={setActive} />
      {preview ? (
        <AppText variant="caption" tone="muted">
          {t('cat.prod.preview', { m3: formatNumber(productM3(preview, 1), 4), tons: formatNumber(productTons(preview, 1), 4) })}
        </AppText>
      ) : null}
    </Sheet>
  );
}
