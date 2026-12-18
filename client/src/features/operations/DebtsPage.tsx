import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePicker } from '@/components/common/DatePicker';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber, parseDecimal } from '@/lib/format';
import { includesText, toNeedle } from '@/lib/search';
import { useAddPayment, useDebts, useDeletePayment, usePayments } from './api';

const money = (value: number): string => formatNumber(value, 0);

/** A customer's payments with a form to add one; `customer` is empty when the payment is for a new name. */
function PaymentsDialog({ customer, names, onClose }: { customer: string; names: string[]; onClose: () => void }) {
  const t = useT();
  const { can } = useAuth();
  const [name, setName] = useState(customer);
  const [date, setDate] = useState(todayYmd());
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ customer?: string; amount?: string }>({});
  const [toDelete, setToDelete] = useState<string | null>(null);
  const payments = usePayments(customer || null);
  const add = useAddPayment();
  const remove = useDeletePayment();

  const submit = () => {
    const value = parseDecimal(amount);
    const next = {
      customer: name.trim() ? undefined : t('debt.errCustomer'),
      amount: value !== null && value >= 1 ? undefined : t('debt.errAmount'),
    };
    setErrors(next);
    if (next.customer || next.amount || value === null) return;
    add.mutate(
      { customer: name.trim(), date, amount: value, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(t('ops.saved'));
          setAmount('');
          setNote('');
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{customer || t('debt.addPayment')}</DialogTitle>
          <DialogDescription>{t('debt.payments')}</DialogDescription>
        </DialogHeader>
        {can('debts', 'create') && (
          <form
            noValidate
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {!customer && (
              <Field id="pay-customer" label={t('debt.customer')} error={errors.customer}>
                <Input id="pay-customer" list="pay-customers" className="h-11" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
                <datalist id="pay-customers">
                  {names.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="pay-date" label={t('col.date')}>
                <DatePicker id="pay-date" value={date} onChange={setDate} />
              </Field>
              <Field id="pay-amount" label={t('debt.amount')} error={errors.amount}>
                <DecimalInput id="pay-amount" className="h-11" value={amount} aria-invalid={Boolean(errors.amount)} onValueChange={setAmount} />
              </Field>
            </div>
            <Field id="pay-note" label={t('col.note')}>
              <Input id="pay-note" className="h-11" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="submit" disabled={add.isPending}>
                {add.isPending && <Loader2 className="animate-spin" />}
                {t('save.save')}
              </Button>
            </DialogFooter>
          </form>
        )}
        {customer && (
          <div className="max-h-64 overflow-y-auto rounded-md border">
            {payments.data?.items.length ? (
              <Table>
                <TableBody>
                  {payments.data.items.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="pl-3">{formatDateShort(p.date)}</TableCell>
                      <TableCell className="num text-right">{money(p.amount)}</TableCell>
                      <TableCell className="max-w-40 truncate text-muted-foreground">{p.note}</TableCell>
                      <TableCell className="w-10">
                        {can('debts', 'delete') && (
                          <Button type="button" variant="ghost" size="icon" aria-label={t('act.delete')} onClick={() => setToDelete(p.id)}>
                            <Trash2 />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-4 text-sm text-muted-foreground">{t('debt.noPayments')}</p>
            )}
          </div>
        )}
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
      </DialogContent>
    </Dialog>
  );
}

/** What each customer owes: nakladnoy totals less received payments. */
export default function DebtsPage() {
  const t = useT();
  const { can } = useAuth();
  const { data, isLoading, error, refetch } = useDebts();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<{ customer: string } | null>(null);
  const needle = toNeedle(search);
  const shown = (data?.customers ?? []).filter((c) => needle === '' || includesText(c.customer, needle));

  return (
    <div>
      <PageHeader
        title={t('debt.title')}
        description={t('debt.description')}
        actions={
          can('debts', 'create') && (
            <Button type="button" onClick={() => setDialog({ customer: '' })}>
              <Plus /> {t('debt.addPayment')}
            </Button>
          )
        }
      />
      {isLoading && <TableSkeleton />}
      {error && !data && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,16rem)_1fr]">
            <Card className="gap-1 px-4 py-4">
              <span className="text-sm text-muted-foreground">{t('debt.totalDebt')}</span>
              <span className="num font-heading text-2xl font-semibold">{money(data.totalDebt)}</span>
            </Card>
            <div className="relative self-end">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input className="h-11 pl-9" aria-label={t('debt.search')} placeholder={t('debt.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          {shown.length === 0 ? (
            <EmptyState title={t('debt.none')} />
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="pl-3">{t('debt.customer')}</TableHead>
                    <TableHead className="text-right">{t('debt.sold')}</TableHead>
                    <TableHead className="text-right">{t('debt.paid')}</TableHead>
                    <TableHead className="text-right">{t('debt.debt')}</TableHead>
                    <TableHead>{t('debt.lastPayment')}</TableHead>
                    <TableHead className="w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((c) => (
                    <TableRow key={c.customer}>
                      <TableCell className="pl-3">
                        {c.customer}
                        {c.unpriced > 0 && (
                          <Badge variant="secondary" className="ml-2">
                            {t('debt.unpriced', { count: c.unpriced })}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="num text-right">{money(c.sold)}</TableCell>
                      <TableCell className="num text-right">{money(c.paid)}</TableCell>
                      <TableCell className={c.debt > 0 ? 'num text-right font-medium text-destructive' : 'num text-right'}>
                        {c.debt < 0 ? `${money(-c.debt)} (${t('debt.prepaid')})` : money(c.debt)}
                      </TableCell>
                      <TableCell>{c.lastPaymentDate ? formatDateShort(c.lastPaymentDate) : '—'}</TableCell>
                      <TableCell>
                        <Button type="button" variant="outline" size="sm" onClick={() => setDialog({ customer: c.customer })}>
                          {t('debt.payments')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
      {dialog && <PaymentsDialog customer={dialog.customer} names={(data?.customers ?? []).map((c) => c.customer)} onClose={() => setDialog(null)} />}
    </div>
  );
}
