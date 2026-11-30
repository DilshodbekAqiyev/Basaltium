import { Package } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import { numericValue, type QtyFormValues } from '@/lib/qtyForm';
import type { ProductDto, ProductSection } from '@/lib/types';
import { productM3, productSpec, productTons, productTotals } from './calc';
import { EntryRow } from './EntryRow';

type Props = {
  products: ProductDto[];
  values: QtyFormValues;
  onChange: (id: string, value: string) => void;
  readOnly: boolean;
};

const SECTIONS: ProductSection[] = ['main', 'nk'];

export function ProductEntrySection({ products, values, onChange, readOnly }: Props) {
  const totals = productTotals(products, values);
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2">
          <Package className="size-4 text-primary" aria-hidden /> Tayyor mahsulot (pachka)
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {SECTIONS.map((section) => {
          const rows = products.filter((p) => p.section === section);
          if (rows.length === 0) return null;
          return (
            <section key={section} aria-label={PRODUCT_SECTION_LABELS[section]}>
              <h3 className="bg-muted/60 px-3 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-4">
                {PRODUCT_SECTION_LABELS[section]}
              </h3>
              <ul className="divide-y">
                {rows.map((p) => {
                  const packs = numericValue(values, p.id);
                  return (
                    <EntryRow
                      key={p.id}
                      id={p.id}
                      name={p.name}
                      meta={productSpec(p)}
                      unit="pachka"
                      value={values[p.id] ?? ''}
                      onChange={(v) => onChange(p.id, v)}
                      readOnly={readOnly}
                      aside={
                        <div className="num text-xs leading-tight">
                          <div className="font-medium text-foreground">{formatTons(productTons(p, packs))} tn</div>
                          <div className="text-muted-foreground">{formatNumber(productM3(p, packs), 3)} m³</div>
                        </div>
                      }
                    />
                  );
                })}
              </ul>
            </section>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/40 px-3 py-3 text-sm sm:px-4">
          <span className="font-medium">Jami</span>
          <span className="num flex gap-4">
            <span>{formatPacks(totals.packs)} pachka</span>
            <span>{formatNumber(totals.m3, 3)} m³</span>
            <span className="font-semibold">{formatTons(totals.tons)} tn</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
