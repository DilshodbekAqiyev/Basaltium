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
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { SHIFT_LABELS } from '@/lib/labels';
import { DOWNTIME_REASONS, useCreateDowntime, useDeleteDowntime, useDowntime, type DowntimeReason } from './api';
import { ShiftBrigadeFields, type ShiftBrigadeValue } from './ShiftBrigadeFields';

const MAX_MINUTES = 720;

function DowntimeDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const [where, setWhere] = useState<ShiftBrigadeValue>({ date: todayYmd(), shift: 'day', brigade: user.brigade ?? 1 });
  const [minutes, setMinutes] = useState('');
  const [reason, setReason] = useState<DowntimeReason>('equipment');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useCreateDowntime();

  const submit = () => {
    const value = Number(minutes.replace(',', '.'));
    if (!Number.isInteger(value) || value < 1 || value > MAX_MINUTES) return setError(t('down.errMinutes'));
    setError(null);
    create.mutate(
      { ...where, minutes: value, reason, note: note.trim() },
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
          <DialogTitle>{t('down.title')}</DialogTitle>
          <DialogDescription>{t('down.description')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <ShiftBrigadeFields idPrefix="down" value={where} onChange={setWhere} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="down-minutes" label={t('down.minutes')} error={error}>
              <DecimalInput id="down-minutes" className="h-11" value={minutes} aria-invalid={Boolean(error)} onValueChange={setMinutes} />
            </Field>
            <Field id="down-reason" label={t('ops.reason')}>
              <Select value={reason} onValueChange={(v) => setReason(v as DowntimeReason)}>
                <SelectTrigger id="down-reason" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOWNTIME_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`down.reason.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field id="down-note" label={t('col.note')}>
            <Input id="down-note" className="h-11" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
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

/** The month's downtime: when and why a brigade's line stood still, with totals by reason and brigade. */
export default function DowntimePage() {
  const t = useT();
  const { can } = useAuth();
  const { byNumber } = useBrigades();
  const [ym, setYm] = useState(currentYearMonth);
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const { data, isLoading, error, refetch } = useDowntime(ym.year, ym.month);
  const remove = useDeleteDowntime();
  const hours = (minutes: number) => t('down.totalValue', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });

  return (
    <div>
      <PageHeader
        title={t('down.title')}
        description={t('down.description')}
        actions={
          <>
            <MonthPicker value={ym} onChange={setYm} />
            {can('downtime', 'create') && (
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
              <span className="num font-heading text-2xl font-semibold">{hours(data.totalMinutes)}</span>
            </Card>
            <Card className="gap-1 px-4 py-4">
              <span className="text-sm text-muted-foreground">{t('ops.byReason')}</span>
              {data.byReason.map((r) => (
                <span key={r.reason} className="flex justify-between text-sm">
                  {t(`down.reason.${r.reason}`)} <span className="num">{hours(r.minutes)}</span>
                </span>
              ))}
            </Card>
            <Card className="gap-1 px-4 py-4">
              <span className="text-sm text-muted-foreground">{t('ops.byBrigade')}</span>
              {data.byBrigade.map((b) => (
                <span key={b.brigade} className="flex justify-between text-sm">
                  {byNumber(b.brigade).name} <span className="num">{hours(b.minutes)}</span>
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
                    <TableHead className="text-right">{t('down.minutes')}</TableHead>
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
                      <TableCell className="num text-right">{row.minutes}</TableCell>
                      <TableCell>{t(`down.reason.${row.reason}`)}</TableCell>
                      <TableCell className="max-w-48 truncate">{row.note}</TableCell>
                      <TableCell>{row.author}</TableCell>
                      <TableCell>
                        {can('downtime', 'delete') && (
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
      {adding && <DowntimeDialog onClose={() => setAdding(false)} />}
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
