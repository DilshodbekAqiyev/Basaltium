import { DatePicker } from '@/components/common/DatePicker';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { ProductSection, StockRowDto } from '@/lib/types';
import { useWarehouseStock } from './api';

type Props = {
  date: string;
  onDateChange: (date: string) => void;
};

const COLUMNS = 7;

/** Rows arrive in report order (section by section); this keeps that order and starts a group at each new section. */
function groupBySection(rows: StockRowDto[]): { section: ProductSection; rows: StockRowDto[] }[] {
  const groups: { section: ProductSection; rows: StockRowDto[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.section === row.section) last.rows.push(row);
    else groups.push({ section: row.section, rows: [row] });
  }
  return groups;
}

/** Finished goods in the warehouse on one day: what the day started with, what was produced and sold, what is left. */
export function StockPanel({ date, onDateChange }: Props) {
  const t = useT();
  const stock = useWarehouseStock(date);
  const sheet = stock.data;
  const groups = sheet ? groupBySection(sheet.rows) : [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
        <DatePicker withStepper value={date} onChange={onDateChange} className="w-52" />
        <p className="text-sm text-muted-foreground">{t('wh.st.formula')}</p>
      </div>
      {!stock.error && stock.isLoading && <TableSkeleton rows={10} cols={COLUMNS} />}
      {stock.error && <ErrorState error={stock.error} onRetry={() => void stock.refetch()} />}
      {sheet && sheet.rows.length === 0 && <EmptyState title={t('wh.st.empty')} />}
      {sheet && sheet.rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="pl-3">{t('col.product')}</TableHead>
                <TableHead className="text-right">{t('wh.st.opening')}</TableHead>
                <TableHead className="text-right">{t('wh.st.produced')}</TableHead>
                <TableHead className="text-right">{t('wh.st.sold')}</TableHead>
                <TableHead className="text-right">{t('wh.st.closing')}</TableHead>
                <TableHead className="text-right">{t('unit.m3')}</TableHead>
                <TableHead className="pr-3 text-right">{t('col.tons')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => [
                <TableRow key={`section-${group.section}`} className="bg-muted/30">
                  <TableCell colSpan={COLUMNS} className="pl-3 text-xs font-medium text-muted-foreground">
                    {PRODUCT_SECTION_LABELS[group.section]}
                  </TableCell>
                </TableRow>,
                ...group.rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-64 pl-3 whitespace-normal">
                      <span className="line-clamp-2 text-sm">{row.name}</span>
                      <span className="text-xs text-muted-foreground">{t('wh.perPack', { count: row.perPack })}</span>
                    </TableCell>
                    <TableCell className="num text-right">{formatPacks(row.opening)}</TableCell>
                    <TableCell className="num text-right">{row.produced ? formatPacks(row.produced) : '—'}</TableCell>
                    <TableCell className="num text-right">{row.sold ? formatPacks(row.sold) : '—'}</TableCell>
                    <TableCell className={row.balance < 0 ? 'num text-right font-medium text-destructive' : 'num text-right font-medium'}>
                      {formatPacks(row.balance)}
                    </TableCell>
                    <TableCell className="num text-right">{formatNumber(row.m3, 2)}</TableCell>
                    <TableCell className="num pr-3 text-right">{formatTons(row.tons)}</TableCell>
                  </TableRow>
                )),
              ])}
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell className="pl-3">{t('entry.total')}</TableCell>
                <TableCell className="num text-right">{formatPacks(sheet.totals.opening)}</TableCell>
                <TableCell className="num text-right">{formatPacks(sheet.totals.produced)}</TableCell>
                <TableCell className="num text-right">{formatPacks(sheet.totals.sold)}</TableCell>
                <TableCell className="num text-right">{formatPacks(sheet.totals.balance)}</TableCell>
                <TableCell className="num text-right">{formatNumber(sheet.totals.m3, 2)}</TableCell>
                <TableCell className="num pr-3 text-right">{formatTons(sheet.totals.tons)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
