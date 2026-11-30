import { useState } from 'react';
import { toast } from 'sonner';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { errorMessage } from '@/lib/api';
import { formatPacks, formatTons } from '@/lib/format';
import { buildPatch, isFormDirty, toFormValues, type QtyFormValues } from '@/lib/qtyForm';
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

/** Keyed by the parent on shift + updatedAt, so a fresh server copy resets the form. */
export function ShiftForm({ report, raws, products }: Props) {
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const [rawValues, setRawValues] = useState<QtyFormValues>(() => toFormValues(report.raw_use, rawIds));
  const [productValues, setProductValues] = useState<QtyFormValues>(() => toFormValues(report.product_out, productIds));
  const save = useSaveShiftReport();
  const readOnly = !report.canEdit;

  const isDirty =
    !readOnly && (isFormDirty(rawValues, report.raw_use, rawIds) || isFormDirty(productValues, report.product_out, productIds));
  const blocker = useUnsavedChanges(isDirty && !save.isPending);
  const totals = productTotals(products, productValues);

  const handleSave = () => {
    save.mutate(
      {
        date: report.date,
        shift: report.shift,
        brigade: report.brigade,
        raw_use: buildPatch(rawValues, rawIds),
        product_out: buildPatch(productValues, productIds),
      },
      {
        onSuccess: () => toast.success('Smena hisoboti saqlandi'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const handleReset = () => {
    setRawValues(toFormValues(report.raw_use, rawIds));
    setProductValues(toFormValues(report.product_out, productIds));
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (isDirty) handleSave();
      }}
    >
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <ProductEntrySection
          products={products}
          values={productValues}
          onChange={(id, value) => setProductValues((prev) => ({ ...prev, [id]: value }))}
          readOnly={readOnly}
        />
        <RawEntrySection
          raws={raws}
          values={rawValues}
          onChange={(id, value) => setRawValues((prev) => ({ ...prev, [id]: value }))}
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
          summary={`${formatPacks(totals.packs)} pachka · ${formatTons(totals.tons)} tn`}
        />
      )}
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  );
}
