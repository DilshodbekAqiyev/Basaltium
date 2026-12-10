import { CalendarCheck } from 'lucide-react';
import { memo, useMemo, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n/store';
import { isoDate, nowParts, weekdayIndex } from '@/lib/dates';
import { formatCell, formatNumber } from '@/lib/format';
import type { DayCells } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface GridColumn {
  key: string;
  header: string;
  title?: string;
  decimals?: number;
  emphasis?: boolean;
}

export type GridValue = number | string | null;

export interface GridCell {
  value: GridValue;
  className?: string;
  /** Rendered before the value, e.g. an over-norm warning. */
  adornment?: ReactNode;
}

export interface GridRow {
  key: string;
  variant: 'item' | 'subtotal' | 'total' | 'section';
  label: string;
  sublabel?: string;
  cells: (GridValue | GridCell)[];
  days: DayCells | null;
}

type Props = {
  caption: string;
  year: number;
  month: number;
  days: number;
  columns: GridColumn[];
  dayCodes: string[];
  rows: GridRow[];
  dayDecimals?: number;
  /** Position of each shown day column inside a day's cells; omitted when every column is shown. */
  dayIndexes?: number[];
};

const SUNDAY = 6;

function asCell(value: GridValue | GridCell): GridCell {
  return value !== null && typeof value === 'object' ? value : { value };
}

function renderValue(value: GridValue, decimals: number): string {
  if (typeof value === 'number') return formatNumber(value, decimals);
  return value ?? '';
}

const stickyCol = 'sticky left-0 z-10 border-r';
const nameWidth = 'min-w-36 max-w-40 sm:min-w-72 sm:max-w-72';

/** Row background, and the opaque equivalent for the sticky name cell so the stripe is continuous. */
const rowTone: Record<Exclude<GridRow['variant'], 'section'>, { row: string; sticky: string }> = {
  item: { row: 'hover:bg-muted', sticky: 'bg-card group-hover:bg-muted' },
  subtotal: { row: 'bg-accent font-semibold', sticky: 'bg-accent' },
  total: { row: 'bg-primary/12 font-semibold', sticky: 'bg-total-row' },
};

/** Tint of a day cell: today wins over Sunday, Sunday over the warehouse sub-column. */
function dayTint(isToday: boolean, isSunday: boolean, isWarehouse: boolean): string | false {
  if (isToday) return 'bg-primary/10';
  if (isSunday) return 'bg-destructive/5';
  return isWarehouse && 'bg-muted/40';
}

function ReportGridImpl({ caption, year, month, days, columns, dayCodes, rows, dayDecimals = 2, dayIndexes }: Props) {
  const t = useT();
  const scrollRef = useRef<HTMLDivElement>(null);
  const nameHeadRef = useRef<HTMLTableCellElement>(null);
  const todayHeadRef = useRef<HTMLTableCellElement>(null);
  const now = nowParts();
  const today = now.year === year && now.month === month ? now.day : null;

  const dayList = useMemo(() => Array.from({ length: days }, (_, i) => i + 1), [days]);
  const sundays = useMemo(
    () => new Set(dayList.filter((d) => weekdayIndex(isoDate(year, month, d)) === SUNDAY)),
    [dayList, year, month],
  );
  const lastCode = dayCodes.length - 1;

  const scrollToToday = () => {
    const container = scrollRef.current;
    const head = todayHeadRef.current;
    if (!container || !head) return;
    const stickyWidth = nameHeadRef.current?.offsetWidth ?? 0;
    container.scrollTo({ left: Math.max(0, head.offsetLeft - stickyWidth - 8), behavior: 'smooth' });
    head.focus({ preventScroll: true });
  };

  return (
    <div className="grid gap-2">
      {today !== null && (
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="lg" onClick={scrollToToday}>
            <CalendarCheck /> {t('report.today')}
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        className="relative max-h-[calc(100svh-15rem)] overflow-auto rounded-xl border bg-card scrollbar-thin outline-none focus-visible:ring-2 focus-visible:ring-ring"
        tabIndex={0}
        aria-label={caption}
      >
        <table className="num w-max min-w-full border-separate border-spacing-0 text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-20 bg-muted text-muted-foreground">
            <tr>
              <th ref={nameHeadRef} rowSpan={2} scope="col" className={cn(stickyCol, nameWidth, 'z-30 border-b bg-muted px-3 py-2 text-left font-semibold')}>
                {t('report.name')}
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  rowSpan={2}
                  scope="col"
                  title={c.title ?? c.header}
                  className={cn('min-w-20 border-r border-b px-2 py-2 text-right font-semibold whitespace-nowrap', c.emphasis && 'text-foreground')}
                >
                  {c.header}
                </th>
              ))}
              {dayList.map((d) => (
                <th
                  key={d}
                  ref={d === today ? todayHeadRef : undefined}
                  tabIndex={d === today ? -1 : undefined}
                  colSpan={dayCodes.length}
                  scope="colgroup"
                  aria-current={d === today ? 'date' : undefined}
                  className={cn(
                    'border-r border-b px-2 py-1 text-center font-semibold outline-none',
                    sundays.has(d) && 'bg-destructive/10 text-destructive',
                    d === today && 'bg-primary/25 text-foreground',
                  )}
                >
                  {d}
                </th>
              ))}
            </tr>
            <tr>
              {dayList.map((d) =>
                dayCodes.map((code, i) => (
                  <th
                    key={`${d}-${i}`}
                    scope="col"
                    className={cn(
                      'min-w-14 border-b px-1.5 py-1 text-center font-medium',
                      i === lastCode && 'border-r',
                      d === today ? 'bg-primary/15 text-foreground' : i === 0 && 'bg-muted-foreground/8',
                    )}
                  >
                    {code}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              if (row.variant === 'section') {
                return (
                  <tr key={row.key}>
                    <th scope="rowgroup" className={cn(stickyCol, 'border-b bg-muted px-3 py-1.5 text-left text-[11px] font-semibold tracking-wide uppercase')}>
                      {row.label}
                    </th>
                    <td colSpan={columns.length + days * dayCodes.length} className="border-b bg-muted" />
                  </tr>
                );
              }
              const tone = rowTone[row.variant];
              return (
                <tr key={row.key} className={cn('group', tone.row)}>
                  <th scope="row" className={cn(stickyCol, nameWidth, tone.sticky, 'border-b px-3 py-1.5 text-left font-normal', row.variant !== 'item' && 'font-semibold')}>
                    <div className="line-clamp-2 leading-snug" title={row.label}>
                      {row.label}
                    </div>
                    {row.sublabel && <div className="text-[11px] leading-tight text-muted-foreground">{row.sublabel}</div>}
                  </th>
                  {row.cells.map((raw, i) => {
                    const cell = asCell(raw);
                    const col = columns[i];
                    return (
                      <td key={col?.key ?? i} className={cn('border-r border-b px-2 py-1.5 text-right whitespace-nowrap', col?.emphasis && 'font-semibold', cell.className)}>
                        {cell.adornment ? (
                          <span className="inline-flex items-center gap-1.5">
                            {cell.adornment}
                            {renderValue(cell.value, col?.decimals ?? 2)}
                          </span>
                        ) : (
                          renderValue(cell.value, col?.decimals ?? 2)
                        )}
                      </td>
                    );
                  })}
                  {dayList.map((d) =>
                    dayCodes.map((_, i) => (
                      <td
                        key={`${d}-${i}`}
                        className={cn('border-b px-1.5 py-1.5 text-right whitespace-nowrap', i === lastCode && 'border-r', dayTint(d === today, sundays.has(d), i === 0))}
                      >
                        {formatCell(row.days?.[d - 1]?.[dayIndexes?.[i] ?? i] ?? null, dayDecimals)}
                      </td>
                    )),
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export const ReportGrid = memo(ReportGridImpl);
