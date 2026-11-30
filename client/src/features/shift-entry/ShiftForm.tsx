import { useState } from 'react';
import { toast } from 'sonner';
import { RemoteChangeAlert } from '@/components/common/RemoteChangeAlert';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { useServerForm, type QtyGroup } from '@/hooks/useServerForm';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { errorMessage } from '@/lib/api';
import { formatPacks, formatTons } from '@/lib/format';
import { buildPatch } from '@/lib/qtyForm';
import type { ProductDto, RawMaterialDto, ShiftReportDto } from '@/lib/types';
import { useSaveShiftReport } from './api';
import { productTotals } from './calc';
import { ProductEntrySection } from './ProductEntrySection';
import { RawEntrySection } from './RawEntrySection';
import { SaveBar } from './SaveBar';

type Props = {
  report: ShiftReportDto;
  raws: RawMaterialDto[];
  products: ProductDto[];
};

type GroupKey = 'raw' | 'product';

/**
 * Keyed by the parent on date|shift|brigade only. Fresh server copies of the same shift are adopted
 * silently while the form is clean; under unsaved edits a banner offers to reload instead.
 */
export function ShiftForm({ report, raws, products }: Props) {
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const groups: Record<GroupKey, QtyGroup<ShiftReportDto>> = {
    raw: { ids: rawIds, pick: (r) => r.raw_use },
    product: { ids: productIds, pick: (r) => r.product_out },
  };
  const form = useServerForm(report, groups);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [hasSaveError, setHasSaveError] = useState(false);
  const save = useSaveShiftReport();
  const readOnly = !report.canEdit;

  const isDirty = !readOnly && form.isDirty;
  const blocker = useUnsavedChanges(isDirty && !save.isPending);
  const totals = productTotals(products, form.values.product);

  const handleChange = (group: GroupKey, id: string, value: string) => {
    form.setValue(group, id, value);
    setSavedAt(null);
    setHasSaveError(false);
  };

  const handleSave = () => {
    save.mutate(
      {
        date: report.date,
        shift: report.shift,
        brigade: report.brigade,
        raw_use: buildPatch(form.values.raw, rawIds),
        product_out: buildPatch(form.values.product, productIds),
      },
      {
        // The mutation writes `data` into the query cache; useServerForm adopts it because it matches the edits.
        onSuccess: (data) => {
          setSavedAt(data.updatedAt ?? '');
          toast.success('Smena hisoboti saqlandi');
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
      {form.hasRemoteChange && <RemoteChangeAlert onReload={handleReset} />}
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <ProductEntrySection
          products={products}
          values={form.values.product}
          onChange={(id, value) => handleChange('product', id, value)}
          readOnly={readOnly}
        />
        <RawEntrySection
          raws={raws}
          values={form.values.raw}
          onChange={(id, value) => handleChange('raw', id, value)}
          readOnly={readOnly}
          shiftTons={totals.tons}
        />
      </div>
      {!readOnly && (
        <SaveBar
          isDirty={isDirty}
          isSaving={save.isPending}
          onSave={handleSave}
          onReset={handleReset}
          savedAt={savedAt}
          hasSaveError={hasSaveError}
          summary={`${formatPacks(totals.packs)} pachka · ${formatTons(totals.tons)} tn`}
        />
      )}
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  );
}
