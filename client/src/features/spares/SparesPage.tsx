import { ArrowDownToLine, ArrowUpFromLine, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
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

/** Internal warehouse: spare parts for production, with the month's receipts (kirim) and issues (chiqim) of each. */
export default function SparesPage() {
  const { canEditSpares } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [itemDialog, setItemDialog] = useState<ItemDialogState>(null);
  const [moveDialog, setMoveDialog] = useState<MoveDialogState>(null);
  const [toDelete, setToDelete] = useState<SpareMoveDto | null>(null);
  const spares = useSpares(ym.year, ym.month);
  const remove = useDeleteSpareMove();
  const data = spares.data;

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => toast.success("Yozuv o'chirildi"),
      onError: (e) => toast.error(errorMessage(e)),
    });
    setToDelete(null);
  };

  return (
    <div>
      <PageHeader
        title="Ichki ombor"
        description="Ishlab chiqarish uchun ehtiyot qismlar: nechta, necha kg yoki necha metr kelgan va ketgan. Boshqa bo'limlarga bog'liq emas."
      />
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <MonthPicker value={ym} onChange={setYm} />
          {canEditSpares && (
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setItemDialog({ item: null })}>
                <Plus /> Yangi qism
              </Button>
              <Button disabled={!data || data.items.length === 0} onClick={() => setMoveDialog({ move: null, kind: 'in' })}>
                <ArrowDownToLine /> Kirim
              </Button>
              <Button variant="secondary" disabled={!data || data.items.length === 0} onClick={() => setMoveDialog({ move: null, kind: 'out' })}>
                <ArrowUpFromLine /> Chiqim
              </Button>
            </div>
          )}
        </div>

        {!spares.error && spares.isLoading && <TableSkeleton rows={8} cols={6} />}
        {spares.error && <ErrorState error={spares.error} onRetry={() => void spares.refetch()} />}
        {data && (
          <>
            {data.items.length === 0 ? (
              <EmptyState title="Ehtiyot qismlar yo'q" description={canEditSpares ? "«Yangi qism» tugmasi bilan birinchi qismni qo'shing." : undefined} />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="pl-3">Ehtiyot qism</TableHead>
                      <TableHead>Birlik</TableHead>
                      <TableHead className="text-right">Oy boshida</TableHead>
                      <TableHead className="text-right">Kirim</TableHead>
                      <TableHead className="text-right">Chiqim</TableHead>
                      <TableHead className="text-right">Oy oxirida</TableHead>
                      <TableHead className={canEditSpares ? 'text-right' : 'pr-3 text-right'}>Hozir omborda</TableHead>
                      {canEditSpares && <TableHead className="pr-3 text-right" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.items.map((i) => (
                      <TableRow key={i.id} className={i.active ? undefined : 'text-muted-foreground'}>
                        <TableCell className="pl-3">
                          {i.name} {!i.active && <Badge variant="secondary">Yashirin</Badge>}
                        </TableCell>
                        <TableCell>{i.unit}</TableCell>
                        <TableCell className="num text-right">{qty(i.opening)}</TableCell>
                        <TableCell className="num text-right">{qty(i.in)}</TableCell>
                        <TableCell className="num text-right">{qty(i.out)}</TableCell>
                        <TableCell className="num text-right">{qty(i.closing)}</TableCell>
                        <TableCell className={`num text-right font-medium ${canEditSpares ? '' : 'pr-3'}`}>{qty(i.balance)}</TableCell>
                        {canEditSpares && (
                          <TableCell className="pr-3 text-right">
                            <Button variant="ghost" size="icon" aria-label={`${i.name}ni tahrirlash`} onClick={() => setItemDialog({ item: i })}>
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

            <h2 className="text-sm font-medium text-muted-foreground">Oy harakatlari</h2>
            {data.moves.length === 0 ? (
              <EmptyState title="Bu oyda kirim-chiqim yo'q" />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="pl-3">Sana</TableHead>
                      <TableHead>Turi</TableHead>
                      <TableHead>Ehtiyot qism</TableHead>
                      <TableHead className="text-right">Miqdor</TableHead>
                      <TableHead>Kimdan / kimga</TableHead>
                      <TableHead>Izoh</TableHead>
                      {canEditSpares && <TableHead className="pr-3 text-right" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.moves.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="num whitespace-nowrap pl-3">{formatDateShort(m.date)}</TableCell>
                        <TableCell>
                          <Badge variant={m.kind === 'in' ? 'default' : 'secondary'}>{m.kind === 'in' ? 'Kirim' : 'Chiqim'}</Badge>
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
                            <Button variant="ghost" size="icon" aria-label="Tahrirlash" onClick={() => setMoveDialog({ move: m, kind: m.kind })}>
                              <Pencil />
                            </Button>
                            <Button variant="ghost" size="icon" aria-label="O'chirish" onClick={() => setToDelete(m)}>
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
        title="Yozuvni o'chirish"
        description={toDelete ? `${toDelete.itemName}: ${toDelete.kind === 'in' ? 'kirim' : 'chiqim'} ${qty(toDelete.qty)} ${toDelete.unit} o'chiriladi.` : ''}
        confirmLabel="O'chirish"
        isDestructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
