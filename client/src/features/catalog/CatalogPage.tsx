import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableCell } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCatalog } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { formatNumber } from '@/lib/format';
import { PRODUCT_SECTION_LABELS, RAW_SECTION_LABELS } from '@/lib/labels';
import { MAX_ALLOCATION_COLUMNS, type ProductDto, type RawMaterialDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { CatalogTable } from './CatalogTable';
import { ProductDialog } from './ProductDialog';
import { RawDialog } from './RawDialog';

type Editing<T> = { item: T | null } | null;

function nextOrder(items: { order: number }[]): number {
  return items.reduce((max, i) => Math.max(max, i.order), 0) + 1;
}

export default function CatalogPage() {
  const t = useT();
  const { data, isLoading, error, refetch } = useCatalog();
  const [tab, setTab] = useState('raws');
  const [rawEditing, setRawEditing] = useState<Editing<RawMaterialDto>>(null);
  const [productEditing, setProductEditing] = useState<Editing<ProductDto>>(null);
  const raws = data?.raws ?? [];
  const products = data?.products ?? [];
  const allocated = raws.filter((r) => r.allocate && r.active).length;

  return (
    <div>
      <PageHeader
        title={t('cat.title')}
        description={t('cat.description')}
        actions={
          <Button size="lg" onClick={() => (tab === 'raws' ? setRawEditing({ item: null }) : setProductEditing({ item: null }))}>
            <Plus /> {tab === 'raws' ? t('cat.addRaw') : t('cat.addProduct')}
          </Button>
        }
      />
      {isLoading && <TableSkeleton rows={10} cols={5} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <Tabs value={tab} onValueChange={setTab}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="raws">{t('cat.tabRaws', { count: raws.length })}</TabsTrigger>
              <TabsTrigger value="products">{t('cat.tabProducts', { count: products.length })}</TabsTrigger>
            </TabsList>
            {tab === 'raws' && (
              <Badge variant={allocated >= MAX_ALLOCATION_COLUMNS ? 'destructive' : 'secondary'} className="h-6">
                {t('cat.allocated', { count: allocated, max: MAX_ALLOCATION_COLUMNS })}
              </Badge>
            )}
          </div>
          <TabsContent value="raws">
            <CatalogTable
              kind="raws"
              items={raws}
              sectionLabels={RAW_SECTION_LABELS}
              headers={[
                { label: t('cat.colUnit') },
                { label: t('cat.colNorm'), className: 'text-right' },
                { label: t('cat.colWarehouse'), className: 'hidden text-center md:table-cell' },
              ]}
              renderMeta={(r) => (
                <>
                  {r.allocate && <Badge variant="secondary">{t('cat.badge.allocate')}</Badge>}
                  {r.excludeFromSubtotal && <Badge variant="outline">{t('cat.badge.noSubtotal')}</Badge>}
                  {r.hiddenInExport && <Badge variant="outline">{t('cat.badge.hidden')}</Badge>}
                </>
              )}
              renderCells={(r) => (
                <>
                  <TableCell>{r.unit}</TableCell>
                  <TableCell className="num text-right">{r.normDisplay === 'number' ? formatNumber(r.norm, 3) : r.normDisplay === 'dash' ? '—' : ''}</TableCell>
                  <TableCell className={cn('hidden text-center md:table-cell', r.trackStock ? 'text-success-ink' : 'text-muted-foreground')}>
                    {r.trackStock ? t('cat.yes') : t('cat.no')}
                  </TableCell>
                </>
              )}
              onEdit={(item) => setRawEditing({ item })}
            />
          </TabsContent>
          <TabsContent value="products">
            <CatalogTable
              kind="products"
              items={products}
              sectionLabels={PRODUCT_SECTION_LABELS}
              headers={[
                { label: t('cat.colSize'), className: 'hidden sm:table-cell' },
                { label: t('cat.colDensity'), className: 'text-right' },
                { label: t('cat.colPerPack'), className: 'text-right' },
              ]}
              renderMeta={() => null}
              renderCells={(p) => (
                <>
                  <TableCell className="num hidden sm:table-cell">
                    {p.length}×{p.width}×{p.thickness}
                  </TableCell>
                  <TableCell className="num text-right">{p.density}</TableCell>
                  <TableCell className="num text-right">{p.perPack}</TableCell>
                </>
              )}
              onEdit={(item) => setProductEditing({ item })}
            />
          </TabsContent>
        </Tabs>
      )}
      {rawEditing && (
        <RawDialog
          open
          onOpenChange={(open) => !open && setRawEditing(null)}
          item={rawEditing.item}
          nextOrder={nextOrder(raws)}
          allocatedCount={allocated}
        />
      )}
      {productEditing && (
        <ProductDialog open onOpenChange={(open) => !open && setProductEditing(null)} item={productEditing.item} nextOrder={nextOrder(products)} />
      )}
    </div>
  );
}
