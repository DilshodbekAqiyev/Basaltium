import { ArrowDownToLine, ArrowUpFromLine, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { currentYearMonth, formatDateShort } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import type { SpareItemDto, SpareMoveDto, SpareMoveKind } from '@/lib/types';
import { useDeleteSpareMove, useSpares } from './api';
import { SpareItemDialog } from './SpareItemDialog';
import { SpareMoveDialog } from './SpareMoveDialog';

const qty = (value: number): string => formatNumber(value, 3);

type ItemDialogState = { item: SpareItemDto | null } | null;
type MoveDialogState = { move: SpareMoveDto | null; kind: SpareMoveKind } | null;

const ALL = 'all';
type KindFilter = typeof ALL | SpareMoveKind;

const includesText = (haystack: string, needle: string): boolean => haystack.toLowerCase().includes(needle);

/** Internal warehouse: spare parts for production, with the month's receipts (kirim) and issues (chiqim) of each. */
export default function SparesPage() {
  const t = useT();
  const { canEditSpares } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [itemDialog, setItemDialog] = useState<ItemDialogState>(null);
  const [moveDialog, setMoveDialog] = useState<MoveDialogState>(null);
  const [toDelete, setToDelete] = useState<SpareMoveDto | null>(null);
  const spares = useSpares(ym.year, ym.month);
  const remove = useDeleteSpareMove();
  const data = spares.data;

  const [search, setSearch] = useState('');
  const [itemFilter, setItemFilter] = useState<string>(ALL);
  const [kindFilter, setKindFilter] = useState<KindFilter>(ALL);
  const needle = search.trim().toLowerCase();
  const filtering = needle !== '' || itemFilter !== ALL || kindFilter !== ALL;
  // A filter naming an item that is gone from the month's list would hide everything: treat it as "all".
  const activeItem = data?.items.some((i) => i.id === itemFilter) ? itemFilter : ALL;
  const shownItems = (data?.items ?? []).filter((i) => (activeItem === ALL || i.id === activeItem) && (needle === '' || includesText(i.name, needle)));
  const shownMoves = (data?.moves ?? []).filter(
    (m) =>
      (activeItem === ALL || m.item === activeItem) &&
      (kindFilter === ALL || m.kind === kindFilter) &&
      (needle === '' || includesText(`${m.itemName} ${m.party} ${m.note}`, needle)),
  );
  const resetFilters = () => {
    setSearch('');
    setItemFilter(ALL);
    setKindFilter(ALL);
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => toast.success(t('spare.deleted')),
      onError: (e) => toast.error(errorMessage(e)),
    });
    setToDelete(null);
  };

  return (
    <div>
      <PageHeader
        title={t('spare.title')}
        description={t('spare.description')}
      />
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <MonthPicker value={ym} onChange={setYm} />
          {canEditSpares && (
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setItemDialog({ item: null })}>
                <Plus /> {t('spare.newItem')}
              </Button>
              <Button disabled={!data || data.items.length === 0} onClick={() => setMoveDialog({ move: null, kind: 'in' })}>
                <ArrowDownToLine /> {t('spare.in')}
              </Button>
              <Button variant="secondary" disabled={!data || data.items.length === 0} onClick={() => setMoveDialog({ move: null, kind: 'out' })}>
                <ArrowUpFromLine /> {t('spare.out')}
              </Button>
            </div>
          )}
        </div>

        {data && data.items.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-10 pl-9"
                placeholder={t('spare.search')}
                aria-label={t('spare.searchLabel')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={activeItem} onValueChange={setItemFilter}>
              <SelectTrigger className="h-10 w-full sm:w-56" aria-label={t('spare.filterItem')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t('spare.allItems')}</SelectItem>
                {data.items.map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={kindFilter} onValueChange={(v) => setKindFilter(v as KindFilter)}>
              <SelectTrigger className="h-10 w-full sm:w-40" aria-label={t('spare.filterKind')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t('spare.kindAll')}</SelectItem>
                <SelectItem value="in">{t('spare.kindIn')}</SelectItem>
                <SelectItem value="out">{t('spare.kindOut')}</SelectItem>
              </SelectContent>
            </Select>
            {filtering && (
              <Button variant="ghost" onClick={resetFilters}>
                <X /> {t('spare.reset')}
              </Button>
            )}
          </div>
        )}

        {!spares.error && spares.isLoading && <TableSkeleton rows={8} cols={6} />}
        {spares.error && <ErrorState error={spares.error} onRetry={() => void spares.refetch()} />}
        {data && (
          <>
            {data.items.length === 0 ? (
              <EmptyState title={t('spare.emptyItems')} description={canEditSpares ? t('spare.emptyItemsHint') : undefined} />
            ) : shownItems.length === 0 ? (
              <EmptyState title={t('spare.noItemMatch')} />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="pl-3">{t('spare.col.item')}</TableHead>
                      <TableHead>{t('spare.col.unit')}</TableHead>
                      <TableHead className="text-right">{t('spare.col.opening')}</TableHead>
                      <TableHead className="text-right">{t('spare.in')}</TableHead>
                      <TableHead className="text-right">{t('spare.out')}</TableHead>
                      <TableHead className="text-right">{t('spare.col.closing')}</TableHead>
                      <TableHead className={canEditSpares ? 'text-right' : 'pr-3 text-right'}>{t('spare.col.balance')}</TableHead>
                      {canEditSpares && <TableHead className="pr-3 text-right" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shownItems.map((i) => (
                      <TableRow key={i.id} className={i.active ? undefined : 'text-muted-foreground'}>
                        <TableCell className="pl-3">
                          {i.name} {!i.active && <Badge variant="secondary">{t('spare.hidden')}</Badge>}
                        </TableCell>
                        <TableCell>{i.unit}</TableCell>
                        <TableCell className="num text-right">{qty(i.opening)}</TableCell>
                        <TableCell className="num text-right">{qty(i.in)}</TableCell>
                        <TableCell className="num text-right">{qty(i.out)}</TableCell>
                        <TableCell className="num text-right">{qty(i.closing)}</TableCell>
                        <TableCell className={`num text-right font-medium ${canEditSpares ? '' : 'pr-3'}`}>{qty(i.balance)}</TableCell>
                        {canEditSpares && (
                          <TableCell className="pr-3 text-right">
                            <Button variant="ghost" size="icon" aria-label={t('spare.editItem', { name: i.name })} onClick={() => setItemDialog({ item: i })}>
                              <Pencil />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <h2 className="text-sm font-medium text-muted-foreground">{t('spare.moves')}</h2>
            {data.moves.length === 0 ? (
              <EmptyState title={t('spare.noMoves')} />
            ) : shownMoves.length === 0 ? (
              <EmptyState title={t('spare.noMoveMatch')} />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="pl-3">{t('col.date')}</TableHead>
                      <TableHead>{t('spare.col.kind')}</TableHead>
                      <TableHead>{t('spare.col.item')}</TableHead>
                      <TableHead className="text-right">{t('spare.col.qty')}</TableHead>
                      <TableHead>{t('spare.col.party')}</TableHead>
                      <TableHead>{t('col.note')}</TableHead>
                      {canEditSpares && <TableHead className="pr-3 text-right" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shownMoves.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="num whitespace-nowrap pl-3">{formatDateShort(m.date)}</TableCell>
                        <TableCell>
                          <Badge variant={m.kind === 'in' ? 'default' : 'secondary'}>{m.kind === 'in' ? t('spare.in') : t('spare.out')}</Badge>
                        </TableCell>
                        <TableCell>{m.itemName}</TableCell>
                        <TableCell className="num whitespace-nowrap text-right">
                          {m.kind === 'in' ? '+' : '−'}
                          {qty(m.qty)} {m.unit}
                        </TableCell>
                        <TableCell>{m.party || '—'}</TableCell>
                        <TableCell className="text-muted-foreground">{m.note}</TableCell>
                        {canEditSpares && (
                          <TableCell className="whitespace-nowrap pr-3 text-right">
                            <Button variant="ghost" size="icon" aria-label={t('act.edit')} onClick={() => setMoveDialog({ move: m, kind: m.kind })}>
                              <Pencil />
                            </Button>
                            <Button variant="ghost" size="icon" aria-label={t('act.delete')} onClick={() => setToDelete(m)}>
                              <Trash2 />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        )}
      </div>

      {itemDialog && <SpareItemDialog item={itemDialog.item} onOpenChange={(open) => !open && setItemDialog(null)} />}
      {moveDialog && data && (
        <SpareMoveDialog items={data.items} move={moveDialog.move} kind={moveDialog.kind} onOpenChange={(open) => !open && setMoveDialog(null)} />
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('spare.deleteTitle')}
        description={
          toDelete
            ? t(toDelete.kind === 'in' ? 'spare.deleteDescriptionIn' : 'spare.deleteDescriptionOut', {
                item: toDelete.itemName,
                qty: qty(toDelete.qty),
                unit: toDelete.unit,
              })
            : ''
        }
        confirmLabel={t('act.delete')}
        isDestructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
