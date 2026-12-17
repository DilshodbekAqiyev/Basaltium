import { Loader2, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { RemoteChangeAlert } from '@/components/common/RemoteChangeAlert';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { useSaveOpenings } from '@/features/monthly-report/api';
import { useServerForm, type QtyGroup } from '@/hooks/useServerForm';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { buildPatch, type QtyFormValues } from '@/lib/qtyForm';
import type { PeriodDto, ProductDto, QtyMap, RawMaterialDto } from '@/lib/types';

type Item = { id: string; name: string; unit: string };

type Props = {
  ym: YearMonth;
  period: PeriodDto;
  raws: RawMaterialDto[];
  products: ProductDto[];
};

function OpeningTable({
  title,
  items,
  auto,
  values,
  onChange,
  disabled,
}: {
  title: string;
  items: Item[];
  auto: QtyMap;
  values: QtyFormValues;
  onChange: (id: string, value: string) => void;
  disabled: boolean;
}) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead className="pl-3">{title}</TableHead>
            <TableHead className="text-right">{t('wh.open.auto')}</TableHead>
            <TableHead className="w-40 pr-3 text-right">{t('wh.open.manual')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const overridden = (values[item.id] ?? '') !== '';
            return (
              <TableRow key={item.id}>
                <TableCell className="max-w-64 pl-3 whitespace-normal">
                  <label htmlFor={`open-${item.id}`} className="line-clamp-2 text-sm">
                    {item.name}
                  </label>
                  <span className="text-xs text-muted-foreground">{item.unit}</span>
                </TableCell>
                <TableCell className={overridden ? 'num text-right text-muted-foreground line-through' : 'num text-right'}>
                  {formatNumber(auto[item.id] ?? 0, 3)}
                </TableCell>
                <TableCell className="pr-3">
                  <DecimalInput
                    id={`open-${item.id}`}
                    allowNegative
                    value={values[item.id] ?? ''}
                    onValueChange={(v) => onChange(item.id, v)}
                    aria-label={`${item.name} (${item.unit})`}
                    disabled={disabled}
                    placeholder={t('wh.open.placeholder')}
                    className="h-10"
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Opening balances: carried over automatically from last month's closing, optionally overridden. */
type GroupKey = 'raw' | 'product';

export function OpeningsPanel({ ym, period, raws, products }: Props) {
  const t = useT();
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  // Overrides: a typed 0 is a real value, so zeroIsEmpty is off.
  const groups: Record<GroupKey, QtyGroup<PeriodDto>> = {
    raw: { ids: rawIds, pick: (p) => p.rawOpening, zeroIsEmpty: false },
    product: { ids: productIds, pick: (p) => p.productOpening, zeroIsEmpty: false },
  };
  const form = useServerForm(period, groups);
  const save = useSaveOpenings();
  const { canEditWarehouse } = useAuth();
  const readOnly = period.locked || !canEditWarehouse;
  const isDirty = !readOnly && form.isDirty;
  const blocker = useUnsavedChanges(isDirty && !save.isPending);

  const handleSave = () => {
    save.mutate(
      {
        ...ym,
        rawOpening: buildPatch(form.values.raw, rawIds, false),
        productOpening: buildPatch(form.values.product, productIds, false),
      },
      {
        onSuccess: () => toast.success(t('wh.open.saved')),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <form noValidate className="grid gap-4" onSubmit={(event) => event.preventDefault()}>
      {form.hasRemoteChange && (
        <RemoteChangeAlert title={t('wh.open.remote')} onReload={() => form.reset()} />
      )}
      <p className="text-sm text-muted-foreground">
        {t('wh.open.hint')}
        {period.locked && (
          <Badge variant="secondary" className="ml-2">
            {t('report.locked')}
          </Badge>
        )}
      </p>
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <OpeningTable
          title={t('wh.open.raw')}
          items={raws}
          auto={period.rawOpeningAuto}
          values={form.values.raw}
          onChange={(id, v) => form.setValue('raw', id, v)}
          disabled={readOnly}
        />
        <OpeningTable
          title={t('wh.open.product')}
          items={products.map((p) => ({ id: p.id, name: p.name, unit: t('unit.pack') }))}
          auto={period.productOpeningAuto}
          values={form.values.product}
          onChange={(id, v) => form.setValue('product', id, v)}
          disabled={readOnly}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="lg" disabled={!isDirty || save.isPending} onClick={() => form.reset()}>
          <RotateCcw /> {t('common.cancel')}
        </Button>
        <Button type="button" size="lg" disabled={!isDirty || save.isPending} onClick={handleSave}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          {t('wh.open.save')}
        </Button>
      </div>
      <UnsavedChangesDialog blocker={blocker} />
    </form>
  );
}
