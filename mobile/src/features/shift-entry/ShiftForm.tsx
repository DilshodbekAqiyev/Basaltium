import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, Notice, Screen, Select, SectionTitle } from '@/components/ui';
import { useServerForm, type QtyGroup } from '@/hooks/useServerForm';
import { useT } from '@/i18n/store';
import { useAuth } from '@/features/auth/useAuth';
import { ApiError, errorMessage } from '@/lib/api';
import { enqueueReport } from '@/lib/offlineQueue';
import { formatNumber, formatPacks, formatTons, percentDelta } from '@/lib/format';
import { DAILY_SECTION_LABELS, PRODUCT_SECTION_LABELS } from '@/lib/labels';
import { buildPatch, numericValue } from '@/lib/qtyForm';
import { toast } from '@/lib/toast';
import type { DailySection, ProductDto, ProductSection, RawMaterialDto, ShiftReportDto } from '@/lib/types';
import { useSaveShiftReport } from './api';
import { productM3, productTons, productTotals } from './calc';
import { QtyRow } from './QtyRow';

interface Props {
  report: ShiftReportDto;
  raws: RawMaterialDto[];
  products: ProductDto[];
  /** Shown above the sections (period selectors, status). */
  header: React.ReactNode;
  onRefresh: () => Promise<unknown>;
}

type GroupKey = 'raw' | 'product';

interface RowState {
  /** Grades the user picked during this edit session. */
  added: ReadonlySet<string>;
  /** Grades whose saved value the user removed; hidden until picked again. */
  removed: ReadonlySet<string>;
}

const EMPTY_ROWS: RowState = { added: new Set(), removed: new Set() };
const PRODUCT_SECTIONS: ProductSection[] = ['main', 'nk', 'sort2', 'sort3'];
const RAW_SECTIONS: DailySection[] = ['stone', 'chemical', 'utility', 'product'];

/**
 * A row is shown while it holds a value, or when it was saved with a value or added in this
 * session (unless removed). Clearing an input therefore never makes the row vanish mid-typing.
 */
function isRowVisible(id: string, values: Record<string, string>, saved: Record<string, number>, rows: RowState): boolean {
  if ((values[id] ?? '').trim() !== '') return true;
  if (rows.removed.has(id)) return false;
  return rows.added.has(id) || (saved[id] ?? 0) !== 0;
}

/**
 * Keyed by the parent on date|shift|brigade only. Fresh server copies of the same shift are adopted
 * silently while the form is clean; under unsaved edits a banner offers to reload instead.
 */
export function ShiftForm({ report, raws, products, header, onRefresh }: Props) {
  const t = useT();
  const [rowState, setRowState] = useState<RowState>(EMPTY_ROWS);
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const groups: Record<GroupKey, QtyGroup<ShiftReportDto>> = {
    raw: { ids: rawIds, pick: (r) => r.raw_use },
    product: { ids: productIds, pick: (r) => r.product_out },
  };
  const form = useServerForm(report, groups);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const save = useSaveShiftReport();
  const { user } = useAuth();
  const readOnly = !report.canEdit;
  const isDirty = !readOnly && form.isDirty;
  const totals = productTotals(products, form.values.product);
  const shown = products.filter((p) => isRowVisible(p.id, form.values.product, report.product_out, rowState));
  const shownIds = new Set(shown.map((p) => p.id));
  const addable = products.filter((p) => !shownIds.has(p.id));

  const change = (group: GroupKey, id: string, value: string) => {
    form.setValue(group, id, value);
    setSavedAt(null);
    setSaveError(null);
  };

  const add = (id: string) =>
    setRowState((prev) => ({ added: new Set([...prev.added, id]), removed: new Set([...prev.removed].filter((x) => x !== id)) }));

  const remove = (id: string) => {
    change('product', id, '');
    setRowState((prev) => ({ added: new Set([...prev.added].filter((x) => x !== id)), removed: new Set([...prev.removed, id]) }));
  };

  const submit = () => {
    const input = {
      date: report.date,
      shift: report.shift,
      brigade: report.brigade,
      raw_use: buildPatch(form.values.raw, rawIds),
      product_out: buildPatch(form.values.product, productIds),
    };
    save.mutate(input, {
      onSuccess: (data) => {
        setSavedAt(data.updatedAt ?? '');
        toast.success(t('entry.saved'));
      },
      onError: (error) => {
        // No connection: the report waits on the phone and goes out by itself when the connection is back.
        if (error instanceof ApiError && error.code === 'NETWORK') {
          void enqueueReport(user.id, input).then(() => {
            setSavedAt('');
            toast.success(t('offline.savedOffline'));
          });
          return;
        }
        setSaveError(errorMessage(error));
        toast.error(errorMessage(error));
      },
    });
  };

  const reset = () => {
    form.reset();
    setRowState(EMPTY_ROWS);
    setSaveError(null);
  };

  const footer = readOnly ? undefined : (
    <View style={{ gap: 8 }}>
      <AppText variant="label" style={{ textAlign: 'center' }}>
        {t('entry.summary', { packs: formatPacks(totals.packs), tons: formatTons(totals.tons) })}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {isDirty ? <Button kind="secondary" label={t('common.cancel')} onPress={reset} style={{ flex: 1 }} /> : null}
        <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={save.isPending} disabled={!isDirty && savedAt !== null} style={{ flex: 2 }} />
      </View>
    </View>
  );

  return (
    <Screen onRefresh={onRefresh} footer={footer}>
      {header}
      {form.hasRemoteChange ? (
        <Card style={{ gap: 10 }}>
          <AppText variant="label">{t('remote.title')}</AppText>
          <AppText variant="caption" tone="muted">
            {t('remote.body')}
          </AppText>
          <Button kind="secondary" icon="refresh" label={t('common.refresh')} onPress={reset} />
        </Card>
      ) : null}
      {saveError ? <Notice>{saveError}</Notice> : null}

      <SectionTitle>{t('entry.products')}</SectionTitle>
      <Card flush>
        {shown.length === 0 ? (
          <View style={{ padding: 16 }}>
            <AppText tone="muted">{t('entry.productsNone')}</AppText>
            {!readOnly ? (
              <AppText variant="caption" tone="muted">
                {t('entry.productsPick')}
              </AppText>
            ) : null}
          </View>
        ) : null}
        {PRODUCT_SECTIONS.map((section) => {
          const rows = shown.filter((p) => p.section === section);
          if (rows.length === 0) return null;
          return (
            <View key={section}>
              <SectionHeading>{PRODUCT_SECTION_LABELS[section]}</SectionHeading>
              {rows.map((p) => {
                const packs = numericValue(form.values.product, p.id);
                return (
                  <QtyRow
                    key={p.id}
                    name={p.name}
                    meta={t('product.spec', { length: p.length, width: p.width, thickness: p.thickness, density: p.density, perPack: p.perPack })}
                    unit={t('unit.pack')}
                    value={form.values.product[p.id] ?? ''}
                    onChange={(v) => change('product', p.id, v)}
                    readOnly={readOnly}
                    onRemove={() => remove(p.id)}
                    removeLabel={t('entry.removeRow', { name: p.name })}
                    aside={
                      packs > 0 ? (
                        <>
                          <AppText variant="number">
                            {formatTons(productTons(p, packs))} {t('unit.tn')}
                          </AppText>
                          <AppText variant="caption" tone="muted">
                            {formatNumber(productM3(p, packs), 3)} {t('unit.m3')}
                          </AppText>
                        </>
                      ) : null
                    }
                  />
                );
              })}
            </View>
          );
        })}
        {!readOnly && addable.length > 0 ? (
          <View style={{ padding: 16 }}>
            <Select
              value={null}
              options={addable.map((p) => ({ value: p.id, label: p.name, hint: PRODUCT_SECTION_LABELS[p.section] }))}
              onChange={add}
              placeholder={`+ ${t('sale.dlg.addProduct')}`}
            />
          </View>
        ) : null}
      </Card>

      <SectionTitle>{t('entry.raws')}</SectionTitle>
      <Card flush>
        {RAW_SECTIONS.map((section) => {
          const rows = raws.filter((r) => (r.dailySection ?? r.section) === section);
          if (rows.length === 0) return null;
          return (
            <View key={section}>
              <SectionHeading>{DAILY_SECTION_LABELS[section]}</SectionHeading>
              {rows.map((r) => {
                const qty = numericValue(form.values.raw, r.id);
                const perTon = qty > 0 && totals.tons > 0 ? qty / totals.tons : null;
                const delta = perTon !== null && r.normDisplay === 'number' ? percentDelta(perTon, r.norm) : null;
                const over = delta !== null && delta > 0;
                return (
                  <QtyRow
                    key={r.id}
                    name={r.name}
                    meta={r.norm !== null && r.normDisplay === 'number' ? t('entry.normLine', { norm: formatNumber(r.norm, 3), unit: r.unit }) : t('entry.unitLine', { unit: r.unit })}
                    unit={r.unit}
                    value={form.values.raw[r.id] ?? ''}
                    onChange={(v) => change('raw', r.id, v)}
                    readOnly={readOnly}
                    aside={
                      perTon !== null ? (
                        <>
                          <AppText variant="number" tone={over ? 'danger' : 'default'}>
                            {formatNumber(perTon, 2)}
                          </AppText>
                          <AppText variant="caption" tone="muted">
                            {t('unit.perTon', { unit: r.unit })}
                          </AppText>
                        </>
                      ) : null
                    }
                  />
                );
              })}
            </View>
          );
        })}
      </Card>
    </Screen>
  );
}

function SectionHeading({ children }: { children: string }) {
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#8884' }}>
      <AppText variant="caption" tone="muted" style={{ textTransform: 'uppercase', fontWeight: '700', letterSpacing: 0.5 }}>
        {children}
      </AppText>
    </View>
  );
}
