import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades, useCatalog } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber, parseDecimal } from '@/lib/format';
import { SHIFT_LABELS } from '@/lib/labels';
import { SCRAP_REASONS, useCreateScrap, useDeleteScrap, useScrap, type ScrapReason } from './api';
import { ShiftBrigadeFields, type ShiftBrigadeValue } from './ShiftBrigadeFields';

function ScrapDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const catalog = useCatalog();
  const [where, setWhere] = useState<ShiftBrigadeValue>({ date: todayYmd(), shift: 'day', brigade: user.brigade ?? 1 });
  const [product, setProduct] = useState('');
  const [packs, setPacks] = useState('');
  const [reason, setReason] = useState<ScrapReason>('crack');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ product?: string; packs?: string }>({});
  const create = useCreateScrap();
  const products = (catalog.data?.products ?? []).filter((p) => p.active && !p.testOnly);

  const submit = () => {
    const amount = parseDecimal(packs);
    const next = {
      product: product ? undefined : t('scrap.errProduct'),
      packs: amount !== null && amount > 0 ? undefined : t('scrap.errPacks'),
    };
    setErrors(next);
    if (next.product || next.packs || amount === null) return;
    create.mutate(
      { ...where, product, packs: amount, reason, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(t('ops.saved'));
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('scrap.title')}</DialogTitle>
          <DialogDescription>{t('scrap.description')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <ShiftBrigadeFields idPrefix="scrap" value={where} onChange={setWhere} />
          <Field id="scrap-product" label={t('scrap.product')} error={errors.product}>
            <Select value={product} onValueChange={setProduct}>
              <SelectTrigger id="scrap-product" className="h-11 w-full" aria-invalid={Boolean(errors.product)}>
                <SelectValue placeholder={t('act.choose')} />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="scrap-packs" label={t('scrap.packs')} error={errors.packs}>
              <DecimalInput id="scrap-packs" className="h-11" value={packs} aria-invalid={Boolean(errors.packs)} onValueChange={setPacks} />
            </Field>
            <Field id="scrap-reason" label={t('ops.reason')}>
              <Select value={reason} onValueChange={(v) => setReason(v as ScrapReason)}>
                <SelectTrigger id="scrap-reason" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCRAP_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`scrap.reason.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field id="scrap-note" label={t('col.note')}>
            <Input id="scrap-note" className="h-11" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" />}
              {t('save.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The month's scrap: how many packs of which grade were written off, why, and by which brigade. */
export default function ScrapPage() {
  const t = useT();
  const { can } = useAuth();
  const { byNumber } = useBrigades();
  const [ym, setYm] = useState(currentYearMonth);
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const { data, isLoading, error, refetch } = useScrap(ym.year, ym.month);
  const remove = useDeleteScrap();

  return (
    <div>
      <PageHeader
        title={t('scrap.title')}
        description={t('scrap.description')}
        actions={
          <>
            <MonthPicker value={ym} onChange={setYm} />
            {can('scrap', 'create') && (
              <Button type="button" onClick={() => setAdding(true)}>
                <Plus /> {t('ops.add')}
              </Button>
            )}
          </>
        }
      />
      {isLoading && <TableSkeleton />}
      {error && !data && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="gap-1 px-4 py-4">
              <span className="text-sm text-muted-foreground">{t('ops.total')}</span>
              <span className="num font-heading text-2xl font-semibold">
                {formatNumber(data.totalPacks, 2)} <span className="text-sm font-normal text-muted-foreground">{t('unit.pack')}</span>
              </span>
            </Card>
            <Card className="gap-1 px-4 py-4">
              <span className="text-sm text-muted-foreground">{t('ops.byReason')}</span>
              {data.byReason.map((r) => (
                <span key={r.reason} className="flex justify-between text-sm">
                  {t(`scrap.reason.${r.reason}`)} <span className="num">{formatNumber(r.packs, 2)}</span>
                </span>
              ))}
            </Card>
            <Card className="gap-1 px-4 py-4">
              <span className="text-sm text-muted-foreground">{t('ops.byBrigade')}</span>
              {data.byBrigade.map((b) => (
                <span key={b.brigade} className="flex justify-between text-sm">
                  {byNumber(b.brigade).name} <span className="num">{formatNumber(b.packs, 2)}</span>
                </span>
              ))}
            </Card>
          </div>
          {data.items.length === 0 ? (
            <EmptyState title={t('ops.empty')} />
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="pl-3">{t('col.date')}</TableHead>
                    <TableHead>{t('ops.shift')}</TableHead>
                    <TableHead>{t('ops.brigade')}</TableHead>
                    <TableHead>{t('scrap.product')}</TableHead>
                    <TableHead className="text-right">{t('scrap.packs')}</TableHead>
                    <TableHead>{t('ops.reason')}</TableHead>
                    <TableHead>{t('col.note')}</TableHead>
                    <TableHead>{t('ops.author')}</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="pl-3">{formatDateShort(row.date)}</TableCell>
                      <TableCell>{SHIFT_LABELS[row.shift]}</TableCell>
                      <TableCell>{byNumber(row.brigade).name}</TableCell>
                      <TableCell>{row.productName}</TableCell>
                      <TableCell className="num text-right">{formatNumber(row.packs, 2)}</TableCell>
                      <TableCell>{t(`scrap.reason.${row.reason}`)}</TableCell>
                      <TableCell className="max-w-48 truncate">{row.note}</TableCell>
                      <TableCell>{row.author}</TableCell>
                      <TableCell>
                        {can('scrap', 'delete') && (
                          <Button type="button" variant="ghost" size="icon" aria-label={t('act.delete')} onClick={() => setToDelete(row.id)}>
                            <Trash2 />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
      {adding && <ScrapDialog onClose={() => setAdding(false)} />}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('ops.deleteTitle')}
        description={t('ops.deleteDescription')}
        confirmLabel={t('act.delete')}
        isDestructive
        onConfirm={() => {
          if (toDelete)
            remove.mutate(toDelete, { onSuccess: () => toast.success(t('ops.deleted')), onError: (e) => toast.error(errorMessage(e)) });
          setToDelete(null);
        }}
      />
    </div>
  );
}
