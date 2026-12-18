import { PackageMinus, PackagePlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { RemoteChangeAlert } from '@/components/common/RemoteChangeAlert';
import { EmptyState } from '@/components/common/States';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { EntryRow } from '@/features/shift-entry/EntryRow';
import { SaveBar } from '@/features/shift-entry/SaveBar';
import { useServerForm, type QtyGroup } from '@/hooks/useServerForm';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatPacks } from '@/lib/format';
import { buildPatch, numericValue } from '@/lib/qtyForm';
import type { ProductDto, RawMaterialDto, WarehouseDayDto } from '@/lib/types';
import { useSaveWarehouseDay } from './api';

type Props = {
  day: WarehouseDayDto;
  raws: RawMaterialDto[];
  products: ProductDto[];
  rawHeader: string;
  productHeader: string;
};

type GroupKey = 'raw' | 'sale';

/** Keyed by the parent on date only; fresh server data is adopted unless it conflicts with unsaved edits. */
export function DailyWarehouseForm({ day, raws, products, rawHeader, productHeader }: Props) {
  const t = useT();
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const groups: Record<GroupKey, QtyGroup<WarehouseDayDto>> = {
    raw: { ids: rawIds, pick: (d) => d.raw_in },
    sale: { ids: productIds, pick: (d) => d.product_sale },
  };
  const form = useServerForm(day, groups);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [hasSaveError, setHasSaveError] = useState(false);
  const save = useSaveWarehouseDay();
  const { can, canEditWarehouse } = useAuth();
  const readOnly = day.locked || !canEditWarehouse;
  // The sales column stays the superadmin's: the warehouse manager's save leaves it alone (the server ignores it too).
  const salesReadOnly = readOnly || !can('warehouse.productSales', 'update');
  const isDirty = !readOnly && form.isDirty;
  const blocker = useUnsavedChanges(isDirty && !save.isPending);
  const soldPacks = productIds.reduce((acc, id) => acc + numericValue(form.values.sale, id), 0);

  const handleChange = (group: GroupKey, id: string, value: string) => {
    form.setValue(group, id, value);
    setSavedAt(null);
    setHasSaveError(false);
  };

  const handleSave = () => {
    save.mutate(
      { date: day.date, raw_in: buildPatch(form.values.raw, rawIds), product_sale: can('warehouse.productSales', 'update') ? buildPatch(form.values.sale, productIds) : {} },
      {
        onSuccess: () => {
          setSavedAt(new Date().toISOString());
          toast.success(t('wh.daily.saved'));
        },
        onError: (error) => {
          setHasSaveError(true);
          toast.error(errorMessage(error));
        },
      },
    );
  };

  const handleReset = () => {
    form.reset();
    setHasSaveError(false);
  };

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()}>
      {form.hasRemoteChange && (
        <RemoteChangeAlert title={t('wh.daily.remote')} onReload={handleReset} />
      )}
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="size-4 text-primary" aria-hidden /> {t('wh.daily.rawTitle')}
            </CardTitle>
            <CardDescription>{rawHeader || t('wh.daily.rawHeader')}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {raws.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t('wh.daily.rawEmpty')} />
              </div>
            ) : (
              <ul className="divide-y">
                {raws.map((r) => (
                  <EntryRow
                    key={r.id}
                    id={`in-${r.id}`}
                    name={r.name}
                    meta={day.receipted.includes(r.id) ? t('wh.daily.fromJournal') : t('entry.unitLine', { unit: r.unit })}
                    unit={r.unit}
                    value={form.values.raw[r.id] ?? ''}
                    onChange={(v) => handleChange('raw', r.id, v)}
                    readOnly={readOnly || day.receipted.includes(r.id)}
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2">
              <PackageMinus className="size-4 text-primary" aria-hidden /> {t('wh.daily.saleTitle')}
            </CardTitle>
            <CardDescription>{productHeader || t('wh.daily.saleHeader')}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-y">
              {products.map((p) => (
                <EntryRow
                  key={p.id}
                  id={`sale-${p.id}`}
                  name={p.name}
                  meta={t('wh.perPack', { count: p.perPack })}
                  unit={t('unit.pack')}
                  value={form.values.sale[p.id] ?? ''}
                  onChange={(v) => handleChange('sale', p.id, v)}
                  readOnly={salesReadOnly}
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
      {!readOnly && (
        <SaveBar
          isDirty={isDirty}
          isSaving={save.isPending}
          onSave={handleSave}
          onReset={handleReset}
          savedAt={savedAt}
          hasSaveError={hasSaveError}
          summary={t('wh.daily.summary', { packs: formatPacks(soldPacks) })}
        />
      )}
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  );
}
