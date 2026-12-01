import { Fragment, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
        onSuccess: () => toast.success(item.active ? 'Nofaol qilindi' : 'Faollashtirildi'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => toast.success("O'chirildi (yozuvlar bo'lsa, nofaol qilinadi)"),
      onError: (error) => toast.error(errorMessage(error)),
    });
    setToDelete(null);
  };

  if (items.length === 0) return <EmptyState title="Ro'yxat bo'sh" description="Yangi pozitsiya qo'shing." />;

  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 pl-3">
              <span className="sr-only">Tartib</span>
            </TableHead>
            <TableHead>Nomi</TableHead>
            {headers.map((h) => (
              <TableHead key={h.label} className={h.className}>
                {h.label}
              </TableHead>
            ))}
            <TableHead className="w-12 pr-3">
              <span className="sr-only">Amallar</span>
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
                    {!item.active && <Badge variant="outline">Nofaol</Badge>}
                    {'testOnly' in item && item.testOnly === true && <Badge variant="outline">test</Badge>}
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
        title="O'chirishni tasdiqlang"
        description={`"${toDelete?.name ?? ''}" o'chiriladi. Agar u bo'yicha yozuvlar mavjud bo'lsa, faqat nofaol qilinadi.`}
        confirmLabel="O'chirish"
        isDestructive
        onConfirm={confirmDelete}
      />
    </Card>
  );
}
