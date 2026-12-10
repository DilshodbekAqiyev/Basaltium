import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RemoteChangeAlert } from '@/components/common/RemoteChangeAlert';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { useServerForm, type QtyGroup } from '@/hooks/useServerForm';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatPacks, formatTons } from '@/lib/format';
import { buildPatch } from '@/lib/qtyForm';
import type { ProductDto, QtyMap, RawMaterialDto, ShiftReportDto } from '@/lib/types';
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

/** Catalog products first (server order), then grades created here that the catalog has not refetched yet. */
function withCreated(products: ProductDto[], created: ProductDto[]): ProductDto[] {
  const known = new Set(products.map((p) => p.id));
  return [...products, ...created.filter((p) => !known.has(p.id))];
}

interface RowState {
  /** Grades the user picked during this edit session. */
  added: ReadonlySet<string>;
  /** Grades whose saved value the user removed; hidden until picked again. */
  removed: ReadonlySet<string>;
}

const EMPTY_ROWS: RowState = { added: new Set(), removed: new Set() };

/**
 * A row is shown while it holds a value, or when it was saved with a value or added in this
 * session (unless removed). Clearing an input therefore never makes the row vanish mid-typing.
 */
function isRowVisible(id: string, values: Record<string, string>, saved: QtyMap, rows: RowState): boolean {
  if ((values[id] ?? '').trim() !== '') return true;
  if (rows.removed.has(id)) return false;
  return rows.added.has(id) || (saved[id] ?? 0) !== 0;
}

/**
 * Keyed by the parent on date|shift|brigade only. Fresh server copies of the same shift are adopted
 * silently while the form is clean; under unsaved edits a banner offers to reload instead.
 */
export function ShiftForm({ report, raws, products }: Props) {
  const t = useT();
  // Grades created from this form, kept until the catalog query returns them too.
  const [created, setCreated] = useState<ProductDto[]>([]);
  const [rowState, setRowState] = useState<RowState>(EMPTY_ROWS);
  const focusId = useRef<string | null>(null);
  const allProducts = withCreated(products, created);
  const rawIds = raws.map((r) => r.id);
  // Every grade that may carry a value stays in the form group, shown or not, so the save
  // patch and the dirty check cover rows that were removed or are not displayed.
  const productIds = allProducts.map((p) => p.id);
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
  const totals = productTotals(allProducts, form.values.product);
  const rows = allProducts.filter((p) => isRowVisible(p.id, form.values.product, report.product_out, rowState));
  const shownIds = new Set(rows.map((p) => p.id));
  const knownIds = new Set(products.map((p) => p.id));

  // Focus the input of a row added from the picker once it has rendered.
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(`qty-${focusId.current}`)?.focus();
    focusId.current = null;
  });

  const handleAdd = (product: ProductDto) => {
    if (!knownIds.has(product.id)) setCreated((prev) => [...prev.filter((p) => p.id !== product.id), product]);
    setRowState((prev) => ({
      added: new Set([...prev.added, product.id]),
      removed: new Set([...prev.removed].filter((id) => id !== product.id)),
    }));
    focusId.current = product.id;
  };

  const handleRemove = (id: string) => {
    handleChange('product', id, '');
    setRowState((prev) => ({
      added: new Set([...prev.added].filter((x) => x !== id)),
      removed: new Set([...prev.removed, id]),
    }));
  };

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
          toast.success(t('entry.saved'));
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
    setRowState(EMPTY_ROWS);
    setHasSaveError(false);
  };

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()}>
      {form.hasRemoteChange && <RemoteChangeAlert onReload={handleReset} />}
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <ProductEntrySection
          rows={rows}
          catalog={allProducts}
          shownIds={shownIds}
          knownIds={knownIds}
          values={form.values.product}
          totals={totals}
          onChange={(id, value) => handleChange('product', id, value)}
          onAdd={handleAdd}
          onRemove={handleRemove}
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
          summary={t('entry.summary', { packs: formatPacks(totals.packs), tons: formatTons(totals.tons) })}
        />
      )}
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  );
}
