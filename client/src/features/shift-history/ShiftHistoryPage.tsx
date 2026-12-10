import { ChevronRight, History, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useShiftList } from '@/features/shift-entry/api';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades, useIsSandboxed } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { currentYearMonth, formatDateLong, formatDateTime } from '@/lib/dates';
import { formatPacks, formatTons } from '@/lib/format';
import { SHIFT_SHORT } from '@/lib/labels';
import { isCoreBrigade, type BrigadeNumber, type ShiftSummaryDto } from '@/lib/types';

const ALL = 'all';

function shiftHref(s: ShiftSummaryDto): string {
  return `/shift?${new URLSearchParams({ date: s.date, shift: s.shift, brigade: String(s.brigade) }).toString()}`;
}

function ShiftIcon({ shift }: { shift: ShiftSummaryDto['shift'] }) {
  return shift === 'day' ? <Sun className="size-3.5 text-primary" aria-hidden /> : <Moon className="size-3.5 text-brigade-2" aria-hidden />;
}

export default function ShiftHistoryPage() {
  const t = useT();
  const [ym, setYm] = useState(currentYearMonth);
  const [brigade, setBrigade] = useState<BrigadeNumber | null>(null);
  const { user, canViewAll } = useAuth();
  const { brigades: allBrigades } = useBrigades();
  // Mirrors the server's visibility: a test brigadier sees only their own brigade, core brigadiers the core ones.
  const sandboxed = useIsSandboxed(user);
  // Open brigades (core and shown added ones) see each other read-only; a hidden one sees itself only.
  const brigades = canViewAll ? allBrigades : sandboxed ? allBrigades.filter((b) => b.number === user.brigade) : allBrigades.filter((b) => b.shown);
  const { data, isLoading, error, refetch } = useShiftList(ym.year, ym.month, brigade);
  const rows = [...(data ?? [])].sort((a, b) => (a.date === b.date ? (a.shift === 'day' ? -1 : 1) : a.date < b.date ? 1 : -1));
  // Totals follow the common report (core brigades); a hidden brigade's own list is all its rows.
  const countedRows = sandboxed ? rows : rows.filter((r) => isCoreBrigade(r.brigade));
  const hasExcluded = countedRows.length < rows.length;
  const totals = countedRows.reduce((acc, r) => ({ packs: acc.packs + r.packs, tons: acc.tons + r.tons }), { packs: 0, tons: 0 });

  return (
    <div>
      <PageHeader
        title={t('history.title')}
        description={t('history.subtitle')}
        actions={
          <>
            <Select value={brigade === null ? ALL : String(brigade)} onValueChange={(v) => setBrigade(v === ALL ? null : (Number(v) as BrigadeNumber))}>
              <SelectTrigger className="h-11 w-44 data-[size=default]:h-11 sm:h-9 sm:data-[size=default]:h-9" aria-label={t('history.filter')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t('history.allBrigades')}</SelectItem>
                {brigades.map((b) => (
                  <SelectItem key={b.number} value={String(b.number)}>
                    {b.test ? `${b.name} ${t('entry.testTag')}` : b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <MonthPicker value={ym} onChange={setYm} />
          </>
        }
      />
      {isLoading && <TableSkeleton rows={8} cols={5} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && rows.length === 0 && (
        <EmptyState icon={History} title={t('history.emptyTitle')} description={t('history.emptyHint')} />
      )}
      {rows.length > 0 && (
        <>
          <Card className="hidden py-0 md:flex">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">{t('entry.date')}</TableHead>
                  <TableHead>{t('entry.shift')}</TableHead>
                  <TableHead>{t('entry.brigade')}</TableHead>
                  <TableHead className="text-right">{t('history.packs')}</TableHead>
                  <TableHead className="text-right">{t('unit.tn')}</TableHead>
                  <TableHead className="text-right">{t('history.items')}</TableHead>
                  <TableHead>{t('history.by')}</TableHead>
                  <TableHead className="w-8 pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={`${s.date}-${s.shift}-${s.brigade}`} className="group relative cursor-pointer">
                    <TableCell className="pl-4 font-medium">
                      <Link to={shiftHref(s)} className="outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:underline focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">
                        {formatDateLong(s.date)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5">
                        <ShiftIcon shift={s.shift} /> {SHIFT_SHORT[s.shift]}
                      </span>
                    </TableCell>
                    <TableCell>
                      <BrigadeChip brigade={s.brigade} />
                    </TableCell>
                    <TableCell className="num text-right">{formatPacks(s.packs)}</TableCell>
                    <TableCell className="num text-right font-medium">{formatTons(s.tons)}</TableCell>
                    <TableCell className="num text-right text-muted-foreground">
                      {s.productItems} / {s.rawItems}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {s.updatedBy}
                      <div>{formatDateTime(s.updatedAt)}</div>
                    </TableCell>
                    <TableCell className="pr-4">
                      <ChevronRight className="size-4 text-muted-foreground group-hover:text-foreground" aria-hidden />
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                  <TableCell className="pl-4" colSpan={3}>
                    {t('history.total', { count: countedRows.length })}
                    {hasExcluded && <span className="ml-2 text-xs font-normal text-muted-foreground">{t('history.testExcluded')}</span>}
                  </TableCell>
                  <TableCell className="num text-right">{formatPacks(totals.packs)}</TableCell>
                  <TableCell className="num text-right">{formatTons(totals.tons)}</TableCell>
                  <TableCell colSpan={3} />
                </TableRow>
              </TableBody>
            </Table>
          </Card>
          <ul className="grid gap-2 md:hidden">
            {rows.map((s) => (
              <li key={`${s.date}-${s.shift}-${s.brigade}`}>
                <Link to={shiftHref(s)} className="flex items-center gap-3 rounded-xl border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <ShiftIcon shift={s.shift} /> {formatDateLong(s.date)}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <BrigadeChip brigade={s.brigade} />
                      <span className="num">
                        {formatPacks(s.packs)} {t('unit.pack')}
                      </span>
                      <span className="num font-medium text-foreground">
                        {formatTons(s.tons)} {t('unit.tn')}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
