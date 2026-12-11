import { Search, X } from 'lucide-react';
import { useState } from 'react';
import { DatePicker } from '@/components/common/DatePicker';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import { includesText, toNeedle } from '@/lib/search';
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
  const [search, setSearch] = useState('');
  const needle = toNeedle(search);
  const shownRows = (sheet?.rows ?? []).filter((r) => needle === '' || includesText(r.name, needle));
  const groups = groupBySection(shownRows);
  // While searching the totals row follows the rows shown.
  const totals =
    !sheet || needle === ''
      ? sheet?.totals
      : shownRows.reduce(
          (sum, r) => ({
            opening: sum.opening + r.opening,
            produced: sum.produced + r.produced,
            sold: sum.sold + r.sold,
            balance: sum.balance + r.balance,
            m3: sum.m3 + r.m3,
            tons: sum.tons + r.tons,
          }),
          { opening: 0, produced: 0, sold: 0, balance: 0, m3: 0, tons: 0 },
        );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
        <DatePicker withStepper value={date} onChange={onDateChange} className="w-52" />
        <p className="text-sm text-muted-foreground">{t('wh.st.formula')}</p>
      </div>
      {sheet && sheet.rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-10 pl-9"
              placeholder={t('wh.st.search')}
              aria-label={t('wh.st.searchLabel')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {needle !== '' && (
            <Button variant="ghost" onClick={() => setSearch('')}>
              <X /> {t('wh.st.reset')}
            </Button>
          )}
        </div>
      )}
      {!stock.error && stock.isLoading && <TableSkeleton rows={10} cols={COLUMNS} />}
      {stock.error && <ErrorState error={stock.error} onRetry={() => void stock.refetch()} />}
      {sheet && sheet.rows.length === 0 && <EmptyState title={t('wh.st.empty')} />}
      {sheet && sheet.rows.length > 0 && shownRows.length === 0 && <EmptyState title={t('wh.st.noMatch')} />}
      {sheet && totals && shownRows.length > 0 && (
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
                <TableCell className="num text-right">{formatPacks(totals.opening)}</TableCell>
                <TableCell className="num text-right">{formatPacks(totals.produced)}</TableCell>
                <TableCell className="num text-right">{formatPacks(totals.sold)}</TableCell>
                <TableCell className="num text-right">{formatPacks(totals.balance)}</TableCell>
                <TableCell className="num text-right">{formatNumber(totals.m3, 2)}</TableCell>
                <TableCell className="num pr-3 text-right">{formatTons(totals.tons)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
