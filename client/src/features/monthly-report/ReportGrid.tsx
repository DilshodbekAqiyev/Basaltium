import { formatCell, formatNumber } from '@/lib/format';
import type { DayCells } from '@/lib/types';
import { cn } from '@/lib/utils';
import { isoDate, weekdayIndex } from '@/lib/dates';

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
};

const SUNDAY = 6;

function asCell(value: GridValue | GridCell): GridCell {
  return value !== null && typeof value === 'object' ? value : { value };
}

function renderValue(value: GridValue, decimals: number): string {
  if (typeof value === 'number') return formatNumber(value, decimals);
  return value ?? '';
}

const stickyCol = 'sticky left-0 z-10 border-r bg-card';
const rowTone: Record<GridRow['variant'], string> = {
  item: 'hover:bg-muted/40',
  subtotal: 'bg-accent/50 font-semibold',
  total: 'bg-primary/12 font-semibold',
  section: 'bg-muted/70',
};

export function ReportGrid({ caption, year, month, days, columns, dayCodes, rows, dayDecimals = 2 }: Props) {
  const dayList = Array.from({ length: days }, (_, i) => i + 1);
  const isSunday = (day: number) => weekdayIndex(isoDate(year, month, day)) === SUNDAY;

  return (
    <div className="relative max-h-[calc(100svh-15rem)] overflow-auto rounded-xl border bg-card scrollbar-thin" tabIndex={0} aria-label={caption}>
      <table className="num w-max min-w-full border-separate border-spacing-0 text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-20 bg-muted text-muted-foreground">
          <tr>
            <th rowSpan={2} scope="col" className={cn(stickyCol, 'z-30 min-w-56 border-b bg-muted px-3 py-2 text-left font-semibold sm:min-w-72')}>
              Nomi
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
                colSpan={dayCodes.length}
                scope="colgroup"
                className={cn('border-r border-b px-2 py-1 text-center font-semibold', isSunday(d) && 'bg-destructive/10 text-destructive')}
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
                  className={cn('min-w-14 border-b px-1.5 py-1 text-center font-medium', i === dayCodes.length - 1 && 'border-r', i === 0 && 'bg-muted-foreground/8')}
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
                  <td colSpan={columns.length + days * dayCodes.length} className="border-b bg-muted/70" />
                </tr>
              );
            }
            return (
              <tr key={row.key} className={rowTone[row.variant]}>
                <th scope="row" className={cn(stickyCol, 'max-w-72 border-b px-3 py-1.5 text-left font-normal', row.variant !== 'item' && 'font-semibold', row.variant === 'total' && 'bg-accent')}>
                  <div className="line-clamp-2 leading-snug" title={row.label}>
                    {row.label}
                  </div>
                  {row.sublabel && <div className="text-[11px] text-muted-foreground">{row.sublabel}</div>}
                </th>
                {row.cells.map((raw, i) => {
                  const cell = asCell(raw);
                  const col = columns[i];
                  return (
                    <td key={col?.key ?? i} className={cn('border-r border-b px-2 py-1.5 text-right whitespace-nowrap', col?.emphasis && 'font-semibold', cell.className)}>
                      {renderValue(cell.value, col?.decimals ?? 2)}
                    </td>
                  );
                })}
                {dayList.map((d) =>
                  dayCodes.map((_, i) => {
                    const value = row.days?.[d - 1]?.[i] ?? null;
                    return (
                      <td
                        key={`${d}-${i}`}
                        className={cn('border-b px-1.5 py-1.5 text-right whitespace-nowrap', i === dayCodes.length - 1 && 'border-r', i === 0 && 'bg-muted/40')}
                      >
                        {formatCell(value, dayDecimals)}
                      </td>
                    );
                  }),
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
