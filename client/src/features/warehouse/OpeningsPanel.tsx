import { Loader2, RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSaveOpenings } from '@/features/monthly-report/api';
import { errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { buildPatch, isFormDirty, toFormValues, type QtyFormValues } from '@/lib/qtyForm';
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
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead className="pl-3">{title}</TableHead>
            <TableHead className="text-right">Avtomatik</TableHead>
            <TableHead className="w-40 pr-3 text-right">Qo'lda kiritilgan</TableHead>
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
                    disabled={disabled}
                    placeholder="avto"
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
export function OpeningsPanel({ ym, period, raws, products }: Props) {
  const rawIds = raws.map((r) => r.id);
  const productIds = products.map((p) => p.id);
  const [rawValues, setRawValues] = useState(() => toFormValues(period.rawOpening, rawIds));
  const [productValues, setProductValues] = useState(() => toFormValues(period.productOpening, productIds));
  const save = useSaveOpenings();
  const isDirty =
    isFormDirty(rawValues, period.rawOpening, rawIds, false) || isFormDirty(productValues, period.productOpening, productIds, false);

  const handleSave = () => {
    save.mutate(
      { ...ym, rawOpening: buildPatch(rawValues, rawIds, false), productOpening: buildPatch(productValues, productIds, false) },
      {
        onSuccess: () => toast.success('Oy boshi qoldiqlari saqlandi'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        "Avtomatik" — oldingi oy oxiridagi qoldiq. Qiymatni o'zgartirish uchun o'ng ustunga kiriting; bo'sh qoldirilsa avtomatik
        qiymat ishlatiladi.
        {period.locked && (
          <Badge variant="secondary" className="ml-2">
            Oy yopilgan
          </Badge>
        )}
      </p>
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <OpeningTable
          title="Xom ashyo"
          items={raws}
          auto={period.rawOpeningAuto}
          values={rawValues}
          onChange={(id, v) => setRawValues((prev) => ({ ...prev, [id]: v }))}
          disabled={period.locked}
        />
        <OpeningTable
          title="Tayyor mahsulot"
          items={products.map((p) => ({ id: p.id, name: p.name, unit: 'pachka' }))}
          auto={period.productOpeningAuto}
          values={productValues}
          onChange={(id, v) => setProductValues((prev) => ({ ...prev, [id]: v }))}
          disabled={period.locked}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="lg"
          disabled={!isDirty || save.isPending}
          onClick={() => {
            setRawValues(toFormValues(period.rawOpening, rawIds));
            setProductValues(toFormValues(period.productOpening, productIds));
          }}
        >
          <RotateCcw /> Bekor qilish
        </Button>
        <Button size="lg" disabled={!isDirty || save.isPending || period.locked} onClick={handleSave}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          Qoldiqlarni saqlash
        </Button>
      </div>
    </div>
  );
}
