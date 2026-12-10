import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT, type MessageKey } from '@/i18n/store';
import { formatDateShort, monthLabel } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import type { RawMaterialDto, ReceiptDto } from '@/lib/types';
import { isRail, materialLabel, type GroupMode, type ReceiptGroup, type ReceiptTotals } from './receiptGroups';

const NUM = 'num text-right whitespace-nowrap';
const qty = (value: number): string => formatNumber(value, 2);

function Diff({ invoice, accepted }: { invoice: number; accepted: number }) {
  const diff = accepted - invoice;
  if (diff === 0) return <span className="text-muted-foreground">0</span>;
  return <span className={diff < 0 ? 'text-destructive' : ''}>{`${diff > 0 ? '+' : ''}${qty(diff)}`}</span>;
}

type TotalsFooterProps = { totals: ReceiptTotals; colSpan: number; trailing?: number };

function TotalsFooter({ totals, colSpan, trailing = 0 }: TotalsFooterProps) {
  const t = useT();
  return (
    <TableFooter>
      <TableRow>
        <TableCell colSpan={colSpan} className="font-medium">
          {t('entry.total')}
        </TableCell>
        <TableCell className={`${NUM} font-medium`}>{qty(totals.invoice)}</TableCell>
        <TableCell className={`${NUM} font-medium`}>{qty(totals.accepted)}</TableCell>
        <TableCell className={`${NUM} font-medium`}>
          <Diff invoice={totals.invoice} accepted={totals.accepted} />
        </TableCell>
        {trailing > 0 && <TableCell colSpan={trailing} />}
      </TableRow>
    </TableFooter>
  );
}

type ListProps = {
  rows: ReceiptDto[];
  itemById: ReadonlyMap<string, RawMaterialDto>;
  /** Months ('YYYY-MM') that are closed: their receipts cannot change. */
  lockedMonths: ReadonlySet<string>;
  canEdit: boolean;
  /** Footer totals; null when the rows mix units. */
  totals: ReceiptTotals | null;
  onEdit: (row: ReceiptDto) => void;
  onDelete: (row: ReceiptDto) => void;
};

export function ReceiptListTable({ rows, itemById, lockedMonths, canEdit, totals, onEdit, onDelete }: ListProps) {
  const t = useT();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">№</TableHead>
          <TableHead>{t('col.date')}</TableHead>
          <TableHead>{t('wh.rc.item')}</TableHead>
          <TableHead className="text-right">{t('wh.rc.invoiceQty')}</TableHead>
          <TableHead className="text-right">{t('wh.rc.acceptedQty')}</TableHead>
          <TableHead className="text-right">{t('wh.rc.diff')}</TableHead>
          <TableHead>{t('wh.tbl.supplier')}</TableHead>
          <TableHead className="text-right">{t('wh.tbl.wagon')}</TableHead>
          <TableHead>{t('col.note')}</TableHead>
          {canEdit && <TableHead className="w-24" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => {
          const item = itemById.get(row.item);
          const editable = canEdit && !lockedMonths.has(row.date.slice(0, 7));
          return (
            <TableRow key={row.id}>
              <TableCell className="text-muted-foreground">{index + 1}</TableCell>
              <TableCell className="whitespace-nowrap">{formatDateShort(row.date)}</TableCell>
              <TableCell>{item ? materialLabel(item.name, isRail(row)) : '—'}</TableCell>
              <TableCell className={NUM}>{qty(row.invoiceQty)}</TableCell>
              <TableCell className={NUM}>{qty(row.acceptedQty)}</TableCell>
              <TableCell className={NUM}>
                <Diff invoice={row.invoiceQty} accepted={row.acceptedQty} />
              </TableCell>
              <TableCell>{row.supplier}</TableCell>
              <TableCell className={NUM}>{row.wagons ?? ''}</TableCell>
              <TableCell className="max-w-64 min-w-32 whitespace-normal text-muted-foreground">{row.note}</TableCell>
              {canEdit && (
                <TableCell className="text-right whitespace-nowrap">
                  {editable && (
                    <>
                      <Button type="button" variant="ghost" size="icon" aria-label={t('act.edit')} onClick={() => onEdit(row)}>
                        <Pencil />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label={t('act.delete')} onClick={() => onDelete(row)}>
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
      {totals && <TotalsFooter totals={totals} colSpan={3} trailing={canEdit ? 4 : 3} />}
    </Table>
  );
}

const PERIOD_HEAD: Record<GroupMode, MessageKey | null> = { day: 'col.date', month: 'wh.tbl.month', source: null };

function periodLabel(mode: GroupMode, period: string | null): string {
  if (!period) return '';
  if (mode === 'day') return formatDateShort(period);
  const [year, month] = period.split('-').map(Number);
  return monthLabel({ year, month });
}

type GroupProps = {
  mode: GroupMode;
  groups: ReceiptGroup[];
  itemById: ReadonlyMap<string, RawMaterialDto>;
  totals: ReceiptTotals | null;
};

export function ReceiptGroupTable({ mode, groups, itemById, totals }: GroupProps) {
  const t = useT();
  const isSource = mode === 'source';
  const periodHead = PERIOD_HEAD[mode];
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {periodHead && <TableHead>{t(periodHead)}</TableHead>}
          <TableHead>{t('wh.rc.item')}</TableHead>
          {isSource && <TableHead>{t('wh.tbl.supplierFrom')}</TableHead>}
          <TableHead className="text-right">{t('wh.tbl.times')}</TableHead>
          <TableHead className="text-right">{t('wh.tbl.wagon')}</TableHead>
          <TableHead className="text-right">{t('wh.rc.invoiceQty')}</TableHead>
          <TableHead className="text-right">{t('wh.rc.acceptedQty')}</TableHead>
          <TableHead className="text-right">{t('wh.rc.diff')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => (
          <TableRow key={group.key}>
            {!isSource && <TableCell className="whitespace-nowrap">{periodLabel(mode, group.period)}</TableCell>}
            <TableCell>{materialLabel(itemById.get(group.item)?.name ?? '—', group.rail)}</TableCell>
            {isSource && <TableCell>{group.supplier}</TableCell>}
            <TableCell className={NUM}>{group.count}</TableCell>
            <TableCell className={NUM}>{group.wagons || ''}</TableCell>
            <TableCell className={NUM}>{qty(group.invoice)}</TableCell>
            <TableCell className={NUM}>{qty(group.accepted)}</TableCell>
            <TableCell className={NUM}>
              <Diff invoice={group.invoice} accepted={group.accepted} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      {totals && (
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2} className="font-medium">
              {t('entry.total')}
            </TableCell>
            <TableCell className={`${NUM} font-medium`}>{totals.count}</TableCell>
            <TableCell className={`${NUM} font-medium`}>{totals.wagons || ''}</TableCell>
            <TableCell className={`${NUM} font-medium`}>{qty(totals.invoice)}</TableCell>
            <TableCell className={`${NUM} font-medium`}>{qty(totals.accepted)}</TableCell>
            <TableCell className={`${NUM} font-medium`}>
              <Diff invoice={totals.invoice} accepted={totals.accepted} />
            </TableCell>
          </TableRow>
        </TableFooter>
      )}
    </Table>
  );
}
