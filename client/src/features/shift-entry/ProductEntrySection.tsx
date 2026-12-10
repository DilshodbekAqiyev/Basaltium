import { Package } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useT } from '@/i18n/store';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import { numericValue, type QtyFormValues } from '@/lib/qtyForm';
import type { ProductDto, ProductSection } from '@/lib/types';
import { productM2, productM3, productSpec, productTons, type ProductTotals } from './calc';
import { EntryRow } from './EntryRow';
import { ProductPicker } from './ProductPicker';

type Props = {
  /** Rows to show: grades with a value in this shift plus grades added while editing. */
  rows: ProductDto[];
  /** Every selectable catalog grade, including ones created in this form; markas are listed from all of them. */
  catalog: ProductDto[];
  /** Grades already shown as rows. */
  shownIds: ReadonlySet<string>;
  knownIds: ReadonlySet<string>;
  values: QtyFormValues;
  totals: ProductTotals;
  onChange: (id: string, value: string) => void;
  onAdd: (product: ProductDto) => void;
  onRemove: (id: string) => void;
  readOnly: boolean;
};

const SECTIONS: ProductSection[] = ['main', 'nk', 'sort2', 'sort3'];

function RowFigures({ product, packs }: { product: ProductDto; packs: number }) {
  const t = useT();
  return (
    <div className="num text-xs leading-tight">
      <div className="font-medium text-foreground">
        {formatTons(productTons(product, packs))} {t('unit.tn')}
      </div>
      <div className="text-muted-foreground">
        {formatNumber(productM3(product, packs), 3)} {t('unit.m3')}
      </div>
      <div className="text-muted-foreground">
        {formatNumber(productM2(product, packs), 2)} {t('unit.m2')}
      </div>
    </div>
  );
}

export function ProductEntrySection({ rows, catalog, shownIds, knownIds, values, totals, onChange, onAdd, onRemove, readOnly }: Props) {
  const t = useT();
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2">
          <Package className="size-4 text-primary" aria-hidden /> {t('entry.products')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {SECTIONS.map((section) => {
          const sectionRows = rows.filter((p) => p.section === section);
          if (sectionRows.length === 0) return null;
          return (
            <section key={section} aria-label={PRODUCT_SECTION_LABELS[section]}>
              <h3 className="bg-muted/60 px-3 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-4">
                {PRODUCT_SECTION_LABELS[section]}
              </h3>
              <ul className="divide-y">
                {sectionRows.map((p) => (
                  <EntryRow
                    key={p.id}
                    id={p.id}
                    name={p.name}
                    meta={productSpec(p)}
                    unit={t('unit.pack')}
                    value={values[p.id] ?? ''}
                    onChange={(v) => onChange(p.id, v)}
                    onRemove={() => onRemove(p.id)}
                    readOnly={readOnly}
                    aside={<RowFigures product={p} packs={numericValue(values, p.id)} />}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        {rows.length === 0 && (
          <p className="px-3 py-4 text-sm text-muted-foreground sm:px-4">
            {readOnly ? t('entry.productsNone') : t('entry.productsPick')}
          </p>
        )}
        {!readOnly && (
          <div className="border-t px-3 py-3 sm:px-4">
            <ProductPicker catalog={catalog} shownIds={shownIds} knownIds={knownIds} onPick={onAdd} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/40 px-3 py-3 text-sm sm:px-4">
          <span className="font-medium">{t('entry.total')}</span>
          <span className="num flex flex-wrap gap-x-4 gap-y-1">
            <span>
              {formatPacks(totals.packs)} {t('unit.pack')}
            </span>
            <span>
              {formatNumber(totals.m2, 2)} {t('unit.m2')}
            </span>
            <span>
              {formatNumber(totals.m3, 3)} {t('unit.m3')}
            </span>
            <span className="font-semibold">
              {formatTons(totals.tons)} {t('unit.tn')}
            </span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
