import { Ban, Download, FileText, Pencil, Plus, Printer, Search, Send, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { includesText, toNeedle } from '@/lib/search';
import type { SaleDto, SaleSummaryDto } from '@/lib/types';
import { downloadNakladnoy, downloadNakladnoyPdf, useCancelSale, useDeleteSale, useSaleMeta, useSales, useSendNakladnoyTelegram } from './api';
import { printNakladnoy } from './printNakladnoy';
import { SaleDialog } from './SaleDialog';

const money = (value: number | null): string => (value === null ? '—' : formatNumber(value, 0));

type DialogState = { sale: SaleDto | null } | null;

function SummaryTable({ title, rows }: { title: string; rows: SaleSummaryDto[] }) {
  const t = useT();
  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead className="pl-3">{title}</TableHead>
            <TableHead className="text-right">{t('sale.col.invoice')}</TableHead>
            <TableHead className="text-right">{t('col.packs')}</TableHead>
            <TableHead className="text-right">{t('unit.m3')}</TableHead>
            <TableHead className="text-right">{t('col.tons')}</TableHead>
            <TableHead className="pr-3 text-right">{t('sale.col.amount')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="pl-3">{r.name}</TableCell>
              <TableCell className="num text-right">{r.sales}</TableCell>
              <TableCell className="num text-right">{formatNumber(r.packs, 0)}</TableCell>
              <TableCell className="num text-right">{formatNumber(r.m3, 3, 3)}</TableCell>
              <TableCell className="num text-right">{formatNumber(r.tons, 3)}</TableCell>
              <TableCell className="num pr-3 text-right">{money(r.amount)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** The month's sales: who bought what, how much was sold, the nakladnoy of each sale as an Excel file. */
export default function SalesPage() {
  const t = useT();
  const { can, canEditSales } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toCancel, setToCancel] = useState<SaleDto | null>(null);
  const [toDelete, setToDelete] = useState<SaleDto | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const remove = useDeleteSale();
  const sales = useSales(ym.year, ym.month);
  const meta = useSaleMeta();
  const cancel = useCancelSale();
  const sendToTelegram = useSendNakladnoyTelegram();
  const data = sales.data;
  const canWrite = canEditSales && data !== undefined && !data.locked;

  const [search, setSearch] = useState('');
  const needle = toNeedle(search);
  const shownSales = (data?.sales ?? []).filter(
    (s) =>
      needle === '' ||
      includesText([s.number, s.customer, s.customerAddress, s.vehicle, s.driver, ...s.lines.map((l) => l.name)].filter(Boolean).join(' '), needle),
  );
  // Cancelled nakladnoys never count towards the totals; while searching the totals follow the rows shown.
  const shownTotals =
    needle === ''
      ? data?.totals
      : shownSales
          .filter((s) => s.status !== 'cancelled')
          .reduce(
            (sum, s) => ({ sales: sum.sales + 1, packs: sum.packs + s.totals.packs, m3: sum.m3 + s.totals.m3, tons: sum.tons + s.totals.tons }),
            { sales: 0, packs: 0, m3: 0, tons: 0 },
          );

  const download = async (sale: SaleDto) => {
    setBusyId(sale.id);
    try {
      await downloadNakladnoy(sale);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const downloadPdf = async (sale: SaleDto) => {
    setBusyId(sale.id);
    try {
      await downloadNakladnoyPdf(sale);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const sendTelegram = (sale: SaleDto) => {
    setBusyId(sale.id);
    sendToTelegram.mutate(sale.id, {
      onSuccess: () => toast.success(t('sale.telegramSent')),
      onError: (e) => toast.error(errorMessage(e)),
      onSettled: () => setBusyId(null),
    });
  };

  const print = (sale: SaleDto) => {
    if (!printNakladnoy(sale)) toast.error(t('sale.printBlocked'));
  };

  const confirmCancel = () => {
    if (!toCancel) return;
    cancel.mutate(toCancel.id, {
      onSuccess: () => toast.success(t('sale.cancelledToast')),
      onError: (e) => toast.error(errorMessage(e)),
    });
    setToCancel(null);
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => toast.success(t('sale.deletedToast')),
      onError: (e) => toast.error(errorMessage(e)),
    });
    setToDelete(null);
  };

  return (
    <div>
      <PageHeader title={t('sale.title')} description={t('sale.description')} />
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <MonthPicker value={ym} onChange={setYm} />
          {data?.locked && <Badge variant="secondary">{t('report.locked')}</Badge>}
          {canEditSales && (
            <Button className="ml-auto" disabled={!canWrite || !meta.data} onClick={() => setDialog({ sale: null })}>
              <Plus /> {t('sale.new')}
            </Button>
          )}
        </div>

        {data && data.sales.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-10 pl-9"
                placeholder={t('sale.search')}
                aria-label={t('sale.searchLabel')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {needle !== '' && (
              <Button variant="ghost" onClick={() => setSearch('')}>
                <X /> {t('sale.reset')}
              </Button>
            )}
          </div>
        )}

        {!sales.error && sales.isLoading && <TableSkeleton rows={8} cols={9} />}
        {sales.error && <ErrorState error={sales.error} onRetry={() => void sales.refetch()} />}
        {data && (
          <>
            <p className="text-sm text-muted-foreground">
              {t('sale.totals', {
                count: data.totals.sales,
                packs: formatNumber(data.totals.packs, 0),
                m3: formatNumber(data.totals.m3, 3, 3),
                tons: formatNumber(data.totals.tons, 3),
              })}
            </p>
            {data.sales.length === 0 ? (
              <EmptyState title={t('sale.empty')} description={canWrite ? t('sale.emptyHint') : undefined} />
            ) : shownSales.length === 0 ? (
              <EmptyState title={t('sale.noMatch')} />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="pl-3">№</TableHead>
                      <TableHead>{t('col.date')}</TableHead>
                      <TableHead>{t('col.customer')}</TableHead>
                      <TableHead>{t('col.product')}</TableHead>
                      <TableHead className="text-right">{t('col.packs')}</TableHead>
                      <TableHead className="text-right">{t('unit.m3')}</TableHead>
                      <TableHead className="text-right">{t('col.tons')}</TableHead>
                      <TableHead className="text-right">{t('sale.col.amount')}</TableHead>
                      <TableHead>{t('sale.col.vehicle')}</TableHead>
                      <TableHead className="pr-3 text-right">{t('sale.col.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shownSales.map((s) => (
                      <TableRow key={s.id} className={s.status === 'cancelled' ? 'text-muted-foreground line-through' : undefined}>
                        <TableCell className="num pl-3">{s.number || '—'}</TableCell>
                        <TableCell className="num whitespace-nowrap">{formatDateShort(s.date)}</TableCell>
                        <TableCell>
                          <div>{s.customer}</div>
                          {s.customerAddress && <div className="text-xs text-muted-foreground">{s.customerAddress}</div>}
                        </TableCell>
                        <TableCell>
                          {s.lines.map((l) => (
                            <div key={l.product} className="whitespace-nowrap">
                              {l.name} <span className="num">× {formatNumber(l.packs, 0)}</span>
                            </div>
                          ))}
                        </TableCell>
                        <TableCell className="num text-right">{formatNumber(s.totals.packs, 0)}</TableCell>
                        <TableCell className="num text-right">{formatNumber(s.totals.m3, 3, 3)}</TableCell>
                        <TableCell className="num text-right">{formatNumber(s.totals.tons, 3)}</TableCell>
                        <TableCell className="num text-right">{money(s.totals.amount)}</TableCell>
                        <TableCell>
                          <div>{s.vehicle || '—'}</div>
                          {s.driver && <div className="text-xs text-muted-foreground">{s.driver}</div>}
                        </TableCell>
                        <TableCell className="pr-3">
                          <div className="flex justify-end gap-1">
                            {s.status === 'cancelled' ? (
                              <Badge variant="outline">{t('sale.cancelledBadge')}</Badge>
                            ) : (
                              <>
                                <Button variant="ghost" size="icon" aria-label={t('sale.printAria')} onClick={() => print(s)}>
                                  <Printer />
                                </Button>
                                <Button variant="ghost" size="icon" aria-label={t('sale.downloadAria')} disabled={busyId === s.id} onClick={() => void download(s)}>
                                  <Download />
                                </Button>
                                <Button variant="ghost" size="icon" aria-label={t('sale.pdfAria')} disabled={busyId === s.id} onClick={() => void downloadPdf(s)}>
                                  <FileText />
                                </Button>
                                <Button variant="ghost" size="icon" aria-label={t('sale.telegramAria')} disabled={busyId === s.id} onClick={() => sendTelegram(s)}>
                                  <Send />
                                </Button>
                                {canWrite && (
                                  <>
                                    <Button variant="ghost" size="icon" aria-label={t('act.edit')} disabled={!meta.data} onClick={() => setDialog({ sale: s })}>
                                      <Pencil />
                                    </Button>
                                    <Button variant="ghost" size="icon" aria-label={t('common.cancel')} onClick={() => setToCancel(s)}>
                                      <Ban />
                                    </Button>
                                  </>
                                )}
                              </>
                            )}
                            {can('sales', 'delete') && !data.locked && (
                              <Button variant="ghost" size="icon" aria-label={t('sale.deleteAria')} onClick={() => setToDelete(s)}>
                                <Trash2 />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={4} className="pl-3 font-medium">
                        {t('sale.totalActive')}
                      </TableCell>
                      <TableCell className="num text-right font-medium">{formatNumber(shownTotals?.packs ?? 0, 0)}</TableCell>
                      <TableCell className="num text-right font-medium">{formatNumber(shownTotals?.m3 ?? 0, 3, 3)}</TableCell>
                      <TableCell className="num text-right font-medium">{formatNumber(shownTotals?.tons ?? 0, 3)}</TableCell>
                      <TableCell colSpan={3} />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
            {data.byCustomer.length > 0 && (
              <div className="grid gap-4 xl:grid-cols-2">
                <SummaryTable title={t('sale.byCustomer')} rows={data.byCustomer} />
                <SummaryTable title={t('sale.byProduct')} rows={data.byProduct} />
              </div>
            )}
          </>
        )}
      </div>

      {dialog && meta.data && (
        <SaleDialog
          key={dialog.sale?.id ?? 'new'}
          sale={dialog.sale}
          defaultDate={todayYmd()}
          meta={meta.data}
          onOpenChange={(open) => !open && setDialog(null)}
        />
      )}
      <ConfirmDialog
        open={toCancel !== null}
        onOpenChange={(open) => !open && setToCancel(null)}
        title={t('sale.cancelTitle')}
        description={
          toCancel &&
          t('sale.cancelDescription', { number: toCancel.number, customer: toCancel.customer, packs: formatNumber(toCancel.totals.packs, 0) })
        }
        confirmLabel={t('common.cancel')}
        isDestructive
        onConfirm={confirmCancel}
      />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('sale.deleteTitle')}
        description={
          toDelete &&
          t('sale.deleteDescription', { number: toDelete.number, customer: toDelete.customer, packs: formatNumber(toDelete.totals.packs, 0) })
        }
        confirmLabel={t('act.delete')}
        isDestructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
