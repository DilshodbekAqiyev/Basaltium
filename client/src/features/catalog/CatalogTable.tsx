import { Fragment, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useDeleteItem, useReorderItems, useUpdateItem, type CatalogKind } from './api';
import { MoveButtons, RowMenu } from './RowActions';

export interface CatalogItem {
  id: string;
  name: string;
  active: boolean;
  section: string;
}

type Props<T extends CatalogItem> = {
  kind: CatalogKind;
  items: T[];
  sectionLabels: Record<string, string>;
  headers: { label: string; className?: string }[];
  renderCells: (item: T) => ReactNode;
  renderMeta: (item: T) => ReactNode;
  onEdit: (item: T) => void;
};

export function CatalogTable<T extends CatalogItem>({ kind, items, sectionLabels, headers, renderCells, renderMeta, onEdit }: Props<T>) {
  const t = useT();
  const [toDelete, setToDelete] = useState<T | null>(null);
  const reorder = useReorderItems(kind);
  const update = useUpdateItem(kind);
  const remove = useDeleteItem(kind);

  const move = (index: number, delta: -1 | 1) => {
    const ids = items.map((i) => i.id);
    const target = index + delta;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorder.mutate(ids, { onError: (error) => toast.error(errorMessage(error)) });
  };

  const toggleActive = (item: T) => {
    update.mutate(
      { id: item.id, patch: { active: !item.active } },
      {
        onSuccess: () => toast.success(item.active ? t('cat.tbl.deactivated') : t('cat.tbl.activated')),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => toast.success(t('cat.tbl.deleted')),
      onError: (error) => toast.error(errorMessage(error)),
    });
    setToDelete(null);
  };

  if (items.length === 0) return <EmptyState title={t('cat.tbl.emptyTitle')} description={t('cat.tbl.emptyDesc')} />;

  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 pl-3">
              <span className="sr-only">{t('cat.tbl.order')}</span>
            </TableHead>
            <TableHead>{t('cat.tbl.name')}</TableHead>
            {headers.map((h) => (
              <TableHead key={h.label} className={h.className}>
                {h.label}
              </TableHead>
            ))}
            <TableHead className="w-12 pr-3">
              <span className="sr-only">{t('cat.tbl.actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item, index) => {
            const sectionStart = index === 0 || items[index - 1].section !== item.section;
            return (
              <Fragment key={item.id}>
              {sectionStart && (
                <TableRow key={`sec-${item.section}`} className="bg-muted/60 hover:bg-muted/60">
                  <TableCell colSpan={headers.length + 3} className="py-1.5 pl-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {sectionLabels[item.section] ?? item.section}
                  </TableCell>
                </TableRow>
              )}
              <TableRow className={cn(!item.active && 'text-muted-foreground')}>
                <TableCell className="pl-3">
                  <MoveButtons
                    name={item.name}
                    canUp={index > 0 && items[index - 1].section === item.section}
                    canDown={index < items.length - 1 && items[index + 1].section === item.section}
                    onMove={(delta) => move(index, delta)}
                  />
                </TableCell>
                <TableCell className="max-w-80 whitespace-normal">
                  <button type="button" className="rounded-sm text-left font-medium hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" onClick={() => onEdit(item)}>
                    <span className="line-clamp-2">{item.name}</span>
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {!item.active && <Badge variant="outline">{t('cat.tbl.inactive')}</Badge>}
                    {'testOnly' in item && item.testOnly === true && <Badge variant="outline">{t('cat.tbl.test')}</Badge>}
                    {renderMeta(item)}
                  </div>
                </TableCell>
                {renderCells(item)}
                <TableCell className="pr-3">
                  <RowMenu name={item.name} active={item.active} onEdit={() => onEdit(item)} onToggleActive={() => toggleActive(item)} onDelete={() => setToDelete(item)} />
                </TableCell>
              </TableRow>
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('cat.tbl.deleteTitle')}
        description={t('cat.tbl.deleteDesc', { name: toDelete?.name ?? '' })}
        confirmLabel={t('act.delete')}
        isDestructive
        onConfirm={confirmDelete}
      />
    </Card>
  );
}
