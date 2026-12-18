import { Download, Plus, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePicker } from '@/components/common/DatePicker';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCatalog } from '@/hooks/useReference';
import { useT, type MessageKey } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { addMonths, currentYearMonth, daysInMonth, formatDateShort, isoDate, todayYmd, type YearMonth } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import type { RawMaterialDto, ReceiptDto } from '@/lib/types';
import { RawMaterialSelect } from './RawMaterialSelect';
import { ReceiptDialog } from './ReceiptDialog';
import { groupReceipts, totalsOf, type GroupMode } from './receiptGroups';
import { ReceiptGroupTable, ReceiptListTable } from './ReceiptTables';
import { downloadReceiptSheet, printReceiptSheet } from './receiptSheet';
import { useDeleteReceipt, useReceipts } from './receiptsApi';

type View = 'list' | GroupMode;

const VIEW_LABELS: Record<View, MessageKey> = {
  list: 'wh.rp.viewList',
  day: 'wh.rp.viewDay',
  month: 'wh.rp.viewMonth',
  source: 'wh.rp.viewSource',
};
const ALL = 'all';

const monthRange = (ym: YearMonth) => ({ from: isoDate(ym.year, ym.month, 1), to: isoDate(ym.year, ym.month, daysInMonth(ym.year, ym.month)) });
const yearRange = (year: number) => ({ from: isoDate(year, 1, 1), to: isoDate(year, 12, 31) });

type DialogState = { receipt: ReceiptDto | null } | null;

/** The intake ledger: every delivery with its supplier over a chosen period, with day / month / source totals. */
export function ReceiptsPanel({ canEdit }: { canEdit: boolean }) {
  const t = useT();
  const [range, setRange] = useState(() => monthRange(currentYearMonth()));
  const [itemFilter, setItemFilter] = useState(ALL);
  const [supplierFilter, setSupplierFilter] = useState(ALL);
  const [view, setView] = useState<View>('list');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toDelete, setToDelete] = useState<ReceiptDto | null>(null);
  const [busy, setBusy] = useState<'excel' | 'print' | null>(null);
  const catalog = useCatalog();
  const filter = {
    ...range,
    item: itemFilter === ALL ? undefined : itemFilter,
    supplier: supplierFilter === ALL ? undefined : supplierFilter,
  };
  const receipts = useReceipts(filter);

  const exportSheet = async (kind: 'excel' | 'print') => {
    setBusy(kind);
    try {
      if (kind === 'excel') await downloadReceiptSheet(filter);
      else if (!(await printReceiptSheet(filter))) toast.error(t('sheet.popupBlocked'));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const remove = useDeleteReceipt();

  const raws = useMemo(() => catalog.data?.raws.filter((r) => r.active && r.trackStock) ?? [], [catalog.data]);
  const itemById = useMemo(() => new Map<string, RawMaterialDto>((catalog.data?.raws ?? []).map((r) => [r.id, r])), [catalog.data]);
  const rows = useMemo(() => receipts.data?.rows ?? [], [receipts.data]);
  const lockedMonths = useMemo(() => new Set(receipts.data?.lockedMonths ?? []), [receipts.data]);
  const groups = useMemo(() => (view === 'list' ? [] : groupReceipts(rows, view, (id) => itemById.get(id)?.order ?? 0)), [rows, view, itemById]);

  // Totals add up only inside one unit (kg); a mixed selection shows none.
  const units = new Set(rows.map((r) => itemById.get(r.item)?.unit ?? ''));
  const unit = units.size === 1 ? [...units][0] : null;
  const totals = units.size <= 1 ? totalsOf(rows) : null;

  const setFrom = (from: string) => setRange((prev) => ({ from, to: prev.to < from ? from : prev.to }));
  const setTo = (to: string) => setRange((prev) => ({ from: prev.from > to ? to : prev.from, to }));
  const error = catalog.error ?? receipts.error;

  const confirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => toast.success(t('wh.rp.deleted')),
      onError: (e) => toast.error(errorMessage(e)),
    });
    setToDelete(null);
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker value={range.from} onChange={setFrom} className="w-48" />
          <span className="text-muted-foreground">—</span>
          <DatePicker value={range.to} onChange={setTo} className="w-48" />
          <Button variant="outline" onClick={() => setRange(monthRange(currentYearMonth()))}>
            {t('wh.rp.thisMonth')}
          </Button>
          <Button variant="outline" onClick={() => setRange(monthRange(addMonths(currentYearMonth(), -1)))}>
            {t('wh.rp.lastMonth')}
          </Button>
          <Button variant="outline" onClick={() => setRange(yearRange(currentYearMonth().year))}>
            {t('wh.rp.thisYear')}
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button variant="outline" disabled={busy !== null} onClick={() => void exportSheet('excel')}>
              <Download /> {t('sheet.excel')}
            </Button>
            <Button variant="outline" disabled={busy !== null} onClick={() => void exportSheet('print')}>
              <Printer /> {t('sheet.print')}
            </Button>
            {canEdit && (
              <Button onClick={() => setDialog({ receipt: null })}>
                <Plus /> {t('wh.rp.add')}
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RawMaterialSelect
            value={itemFilter}
            onValueChange={setItemFilter}
            raws={raws}
            allLabel={{ value: ALL, label: t('wh.rp.allRaws') }}
            className="h-10 w-72"
          />
          <Select value={supplierFilter} onValueChange={setSupplierFilter}>
            <SelectTrigger className="h-10 w-64" aria-label={t('wh.tbl.supplier')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('wh.rp.allSuppliers')}</SelectItem>
              {(receipts.data?.suppliers ?? []).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-fit group-data-horizontal/tabs:h-auto">
            {(Object.keys(VIEW_LABELS) as View[]).map((v) => (
              <TabsTrigger key={v} value={v} className="px-3">
                {t(VIEW_LABELS[v])}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {!error && (catalog.isLoading || receipts.isLoading) && <TableSkeleton rows={8} cols={7} />}
      {error && (
        <ErrorState
          error={error}
          onRetry={() => {
            void catalog.refetch();
            void receipts.refetch();
          }}
        />
      )}
      {receipts.data && catalog.data && (
        <>
          <p className="text-sm text-muted-foreground">
            {t('wh.rp.summary', { from: formatDateShort(range.from), to: formatDateShort(range.to), count: rows.length })}
            {totals && unit !== null && t('wh.rp.summaryAccepted', { qty: formatNumber(totals.accepted, 2), unit })}
            {totals && totals.wagons > 0 && t('wh.rp.summaryWagons', { count: totals.wagons })}
          </p>
          {rows.length === 0 ? (
            <EmptyState title={t('wh.rp.empty')} description={canEdit ? t('wh.rp.emptyHint') : undefined} />
          ) : (
            <Card className="py-0">
              <CardContent className="overflow-x-auto px-0">
                {view === 'list' ? (
                  <ReceiptListTable
                    rows={rows}
                    itemById={itemById}
                    lockedMonths={lockedMonths}
                    canEdit={canEdit}
                    totals={totals}
                    onEdit={(receipt) => setDialog({ receipt })}
                    onDelete={setToDelete}
                  />
                ) : (
                  <ReceiptGroupTable mode={view} groups={groups} itemById={itemById} totals={totals} />
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {dialog && (
        <ReceiptDialog
          key={dialog.receipt?.id ?? 'new'}
          receipt={dialog.receipt}
          defaultDate={todayYmd()}
          raws={raws}
          suppliers={receipts.data?.suppliers ?? []}
          onOpenChange={(open) => !open && setDialog(null)}
        />
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('wh.rp.deleteTitle')}
        description={
          toDelete &&
          t('wh.rp.deleteDescription', {
            date: formatDateShort(toDelete.date),
            item: itemById.get(toDelete.item)?.name ?? '',
            qty: formatNumber(toDelete.acceptedQty, 2),
            supplier: toDelete.supplier,
          })
        }
        confirmLabel={t('act.delete')}
        isDestructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
