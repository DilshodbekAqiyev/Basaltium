import { PackageMinus, PackagePlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/States';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EntryRow } from '@/features/shift-entry/EntryRow';
import { SaveBar } from '@/features/shift-entry/SaveBar';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { errorMessage } from '@/lib/api';
import { formatPacks } from '@/lib/format';
import { buildPatch, isFormDirty, numericValue, toFormValues, type QtyFormValues } from '@/lib/qtyForm';
import type { ProductDto, RawMaterialDto, WarehouseDayDto } from '@/lib/types';
import { useSaveWarehouseDay } from './api';

type Props = {
  day: WarehouseDayDto;
  raws: RawMaterialDto[];
  products: ProductDto[];
  rawHeader: string;
  productHeader: string;
};

export function DailyWarehouseForm({ day, raws, products, rawHeader, productHeader }: Props) {
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const [rawValues, setRawValues] = useState<QtyFormValues>(() => toFormValues(day.raw_in, rawIds));
  const [saleValues, setSaleValues] = useState<QtyFormValues>(() => toFormValues(day.product_sale, productIds));
  const save = useSaveWarehouseDay();
  const readOnly = day.locked;
  const isDirty = !readOnly && (isFormDirty(rawValues, day.raw_in, rawIds) || isFormDirty(saleValues, day.product_sale, productIds));
  const blocker = useUnsavedChanges(isDirty && !save.isPending);
  const soldPacks = productIds.reduce((acc, id) => acc + numericValue(saleValues, id), 0);

  const handleSave = () => {
    save.mutate(
      { date: day.date, raw_in: buildPatch(rawValues, rawIds), product_sale: buildPatch(saleValues, productIds) },
      {
        onSuccess: () => toast.success("Ombor ma'lumotlari saqlandi"),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <div>
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="size-4 text-primary" aria-hidden /> Xom ashyo kirimi (КИРИМ)
            </CardTitle>
            <CardDescription>{rawHeader || 'Faqat omborda hisobi yuritiladigan xom ashyolar'}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {raws.length === 0 ? (
              <div className="p-4">
                <EmptyState title="Hisobi yuritiladigan xom ashyo yo'q" />
              </div>
            ) : (
              <ul className="divide-y">
                {raws.map((r) => (
                  <EntryRow
                    key={r.id}
                    id={`in-${r.id}`}
                    name={r.name}
                    meta={`O'lchov birligi: ${r.unit}`}
                    unit={r.unit}
                    value={rawValues[r.id] ?? ''}
                    onChange={(v) => setRawValues((prev) => ({ ...prev, [r.id]: v }))}
                    readOnly={readOnly}
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2">
              <PackageMinus className="size-4 text-primary" aria-hidden /> Mahsulot sotuvi (СОТУВ)
            </CardTitle>
            <CardDescription>{productHeader || 'Sotilgan / jo‘natilgan pachkalar'}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-y">
              {products.map((p) => (
                <EntryRow
                  key={p.id}
                  id={`sale-${p.id}`}
                  name={p.name}
                  meta={`${p.perPack} dona/pachka`}
                  unit="pachka"
                  value={saleValues[p.id] ?? ''}
                  onChange={(v) => setSaleValues((prev) => ({ ...prev, [p.id]: v }))}
                  readOnly={readOnly}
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
          onReset={() => {
            setRawValues(toFormValues(day.raw_in, rawIds));
            setSaleValues(toFormValues(day.product_sale, productIds));
          }}
          summary={`Sotuv: ${formatPacks(soldPacks)} pachka`}
        />
      )}
      <UnsavedChangesDialog blocker={blocker} />
    </div>
  );
}
